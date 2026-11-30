// ONE tooltip for the whole page, drawn by the page itself (23.09).
// No native `title` tooltip is ever drawn: every title is moved into data-tip (below), so whether a browser would draw
// one does not matter. The game's embedded browser (CEF) does deliver pointer moves - :hover looks work there, and so
// does the delayed hover below (the user, 29.11 after 1.44) -; the right button and Shift + click reach a page only
// where the mod lets them through (the Replays window), Ctrl/Alt + click not at all (23.09). A bubble popping up under
// a passing pointer drew the eye off the scene (user 23.09), so by default nothing shows on hover:
// - an element that does nothing on a left click (a figure, a tile of the scene, a line of a popover): a click shows
//   its words by the pointer; a second click on it, a press elsewhere, Escape, a scroll or a resize close them;
// - an element that acts on a click (a button, a tile of Config, a shell chip) is reached through the HELP MODE.
//   An element with data-tip-tint="cyan|magenta" (a Circle tile, 25.09) draws the heading of its words in that colour,
//   in its own bubble and in its group of a help dot.
//   An icon inside a control that marks itself data-tip-own (a crit icon on a shot tile, 25.09) is a picture of its
//   own: a click on it shows its words, and the control around it does not see that click.
//   A help dot (<button class="help-dot" data-help-for="id id ...">?</button>, one per cluster of controls) shows the
//   short summary of its cluster - one group per element it lists that is on screen, led by the element's glyph -
//   and turns the mode on: the dot lit, the help cursor over the page. In the mode a press on ANY element with words
//   shows them and does nothing else: the press, the release, the click and a double-click are taken in the window's
//   capture phase, before every listener of the page, and stopped with their defaults - no control, no <details>, no
//   label and not the 3D scene sees them; the keys are left alone. The mode ends with Escape, the same dot again or a
//   press on a place with no words (the bubble goes with it); another dot moves it to its own cluster. A dot is
//   hidden while every element it lists is hidden.
// - every `title` of the page lives in data-tip, so no browser draws a tooltip of its own: the markup's are moved at
//   start; `el.title = words` - how the page writes them all - writes data-tip and `el.title` reads it back (a page
//   comparing before it writes keeps comparing its own words); ONE MutationObserver moves a title attribute written
//   any other way (setAttribute) and follows the words of the bubble that is up. None of the page's per-frame writes
//   of text or of a tooltip reaches it: it watches the attribute `title` of the page, not its text;
// - the words are one plain-text markup for every title (23.09), readable as is in a native tooltip and drawn here
//   with createElement/textContent only - a title is data (a record's names), never HTML:
//     lines split by '\n'; the first line is the heading, drawn bold (unless it is a sentence: ends in . ! ?);
//     '• Key: text' is an item, its key up to the first ': ' bold; '• text' an item without a key;
//     an empty line starts a new group (a gap); any other line is a paragraph.
// THE DELAYED HOVER (23.11, NOTEBOOK Z10) - a page's opt-in, <html data-tip-hover="ms"> (Replays: 1800; Hits does not set
// it and is unchanged): the mouse resting on a NON-CLICKABLE element with words (a label of a figure, a word, a figure,
// a state mark - what `interactive` does not call a control) for that long, no button down, shows a SMALL bubble -
// the heading and the one line under it (gist), at most 280 px - placed by the element, never over it (below it in the
// upper half of the window, above it in the lower half; beside it when that would cover the middle of the view). Moving
// off the element, a press, the wheel, a key, a scroll or the pointer leaving the window closes it; nothing while the help
// mode is on or a click's bubble is up. A clickable thing (a button, a switch, a slider, a row, a chip) shows nothing on
// hover - a bubble there gets in the way of working with it (the user, 29.11 after 1.44); its words stay whole in the
// help mode. On such a page an element marked aria-disabled="true" (a control that cannot act now) is a picture: a plain
// click, and the hover, show why it is off.
// A HELP DOT THAT LISTS ONLY ITSELF (Replays' #help-replays, 29.11 after 1.44): its bubble is its own words WHOLE (a key
// to the help mode and the scene's controls), not a list of the elements around it - each element explains itself when
// it is clicked in the mode; no "click any of them" line under it (data-help-own).
// Listeners on the document and the window only, none per element, nothing per frame; layout is read only when a
// bubble opens or its words change. The bubble takes no pointer events. ES5, like the rest of the page.
(function () {
  'use strict';
  var win = window, doc = document;
  if (win.BullbaTips || !doc || !doc.addEventListener) return;

  var GAP_X = 12, GAP_Y = 18, ABOVE = 8, EDGE = 6, NEAR = 6, STILL = 4;
  var HOVER_MS = Math.max(0, parseInt(doc.documentElement.getAttribute('data-tip-hover'), 10) || 0);
  var HELP = 'data-help-for', TIP = 'data-tip', MODE = 'data-help-mode', OWN = 'data-tip-own';
  // The bubble's background: the page's --tip-bg where it sets one (Replays: its --tile, so the bubble follows its panel
  // opacity as every panel there does, 29.11 after 1.44), else the solid #172330 (Hits: unchanged).
  // The bubble wears the page's own panel - the choice lists' background and border, 13 px text - and nothing more:
  // no accent edge, no shade (user 23.09: they drew the eye). The markup: a bold heading, items hanging off a grey
  // bullet with a bold key, a gap between groups; a help bubble is wider and gives each group its element's glyph.
  // The help dot: one small round "?" wherever it stands, one look above whatever the row around it gives a button
  // (hence the doubled class); a lighter edge under the pointer, gold while its help mode is on.
  var DOT = 'button.help-dot.help-dot[data-help-for]';
  // A help that opens a box of its own (the vehicle list's <details>, its summary .help-dot) wears the same dot, gold
  // while open: one look for every "?" of the page.
  var BOX = 'details>summary.help-dot.help-dot';
  function dotCss(suffix) { return DOT + suffix + ',' + BOX + suffix; }
  var CSS = '#page-tip{position:fixed;left:0;top:0;z-index:10000;box-sizing:border-box;max-width:360px;'
    + 'max-width:min(360px,calc(100vw - 12px));padding:6px 10px 7px;border:1px solid #35475a;border-radius:6px;'
    + 'background:var(--tip-bg,#172330);color:#e5edf5;font-size:13px;font-weight:400;font-style:normal;line-height:1.4;'
    + 'letter-spacing:normal;text-align:left;text-transform:none;text-shadow:none;white-space:pre-line;'
    + 'overflow-wrap:break-word;word-wrap:break-word;box-shadow:none;pointer-events:none;-webkit-user-select:none;user-select:none}'
    + '#page-tip[hidden]{display:none}'
    + '#page-tip[data-help]{max-width:520px;max-width:min(520px,calc(100vw - 12px))}'
    + '#page-tip[data-hover]{max-width:280px;max-width:min(280px,calc(100vw - 12px));padding:4px 8px 5px;font-size:12px;line-height:16px}'
    + '#page-tip .tip-h,#page-tip .tip-li>b,#page-tip .tip-glyph{font-weight:600}'
    + '#page-tip .tip-li{position:relative;padding-left:13px}'
    + '#page-tip .tip-li::before{content:"\\2022";position:absolute;left:2px;top:0;color:#96a9bd}'
    + '#page-tip .tip-h+div{margin-top:3px}#page-tip div.tip-gap{margin-top:7px}'
    // A ring's colour named in words is shown in that colour (user, 24.09): the page's --aim-live and --aim-shot.
    + '#page-tip .tip-cyan{color:#5ee0ff}#page-tip .tip-magenta{color:#ff5ad6}'
    + '#page-tip .tip-row+.tip-row{margin-top:8px}'
    + '#page-tip .tip-glyph{margin-right:7px}'
    // A help bubble ends with how to go on - drawn by CSS, so the bubble's groups stay the elements' own.
    + '#page-tip[data-help]:not([data-help-own])::after{content:"Click any of them for details, Esc to leave";display:block;margin-top:8px;color:#96a9bd;font-size:12px}'
    + '#page-tip .tip-glyph img{height:18px;width:auto;vertical-align:-4px}'
    + dotCss('') + '{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;'
    + 'align-self:center;box-sizing:border-box;width:18px;height:18px;min-width:0;min-height:0;margin:0;padding:0;'
    + 'border:1px solid rgba(157,174,191,.55);border-radius:50%;background:rgba(23,35,48,.35);color:#96a9bd;'
    + 'font-family:inherit;font-size:11px;font-weight:700;font-style:normal;line-height:1;letter-spacing:0;'
    + 'text-transform:none;text-shadow:none;box-shadow:none;vertical-align:middle;cursor:help}'
    + dotCss(':hover') + '{border-color:#c9d3dd;color:#e5edf5;background:rgba(38,55,73,.45)}'
    + DOT + '[data-open],details[open]>summary.help-dot.help-dot{border-color:var(--gold,#eac36e);color:var(--gold,#eac36e);background:#302b23}'
    + dotCss(':focus-visible') + '{outline:2px solid var(--gold,#eac36e);outline-offset:2px}'
    + dotCss('[hidden]') + '{display:none}' + BOX + '::after{content:none}'
    // The help mode: the help cursor over the whole page, whatever an element or the scene sets for itself.
    + 'html[' + MODE + '],html[' + MODE + '] *{cursor:help!important}';
  // What a click already means something on: its click keeps its action and shows nothing (the help mode shows it).
  var ACTIVE_TAGS = {A: 1, BUTTON: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, SUMMARY: 1, LABEL: 1, OPTION: 1, AUDIO: 1, VIDEO: 1};
  var ACTIVE_ROLES = /^(button|link|checkbox|switch|tab|menuitem|menuitemcheckbox|menuitemradio|option|radio|slider|spinbutton|textbox|searchbox|combobox|treeitem)$/;
  var PASSIVE = {capture: true, passive: true}, TAKE = {capture: true, passive: false};
  // The help mode takes a whole press: its first event down to the click, and a double-click after it.
  var PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'];
  // What the one observer follows: a title attribute written anywhere (and, where el.title could not be taken over,
  // the elements added with one); the `hidden` of the few boxes that decide whether a help dot stands; the words of
  // the element whose bubble is up, or for a help bubble the words and `hidden` of what its dot lists.
  var TITLES = {attributes: true, attributeFilter: ['title'], subtree: true};
  var TITLES_ADDED = {attributes: true, attributeFilter: ['title'], subtree: true, childList: true};
  var HIDDEN = {attributes: true, attributeFilter: ['hidden']};
  var WORDS = {attributes: true, attributeFilter: [TIP, 'hidden']};
  var LISTED = {attributes: true, attributeFilter: [TIP, 'hidden'], subtree: true};

  var bubble = null, style = null;
  var shownEl = null, shownKey = '', anchorX = 0, anchorY = 0, placeQueued = false;
  var helpDot = null, pressed = false, eatDouble = false;
  var hovered = false, hoverEl = null, hoverTimer = 0, hoverX = 0, hoverY = 0;   // the delayed hover (HOVER_MS)
  var hoverNo = null;     // the target last found clickable (no hover bubble there)
  var observer = typeof win.MutationObserver === 'function' ? new win.MutationObserver(changed) : null;
  var direct = false;     // el.title writes data-tip itself (takeTitle)
  var dots = [], boxes = [];

  // --- The words: data-tip, never title --------------------------------------------------------------------
  function park(el) {
    var t = el.getAttribute('title');
    if (t === null) return;
    el.setAttribute(TIP, t);
    el.removeAttribute('title');
  }
  function parkAll(node) {
    if (!node || node.nodeType !== 1) return;
    park(node);
    var found = node.querySelectorAll ? node.querySelectorAll('[title]') : [];
    for (var i = 0; i < found.length; i++) park(found[i]);
  }
  // `el.title = words` writes data-tip, `el.title` reads it back - HTML elements only. Where the accessor cannot be
  // replaced the observer also watches the elements the page adds, and moves their titles.
  function takeTitle() {
    var proto = win.HTMLElement && win.HTMLElement.prototype, own = null;
    try { own = proto ? Object.getOwnPropertyDescriptor(proto, 'title') : null; } catch (e) { own = null; }
    if (!own || !own.configurable || typeof own.get !== 'function' || typeof own.set !== 'function') return false;
    try {
      Object.defineProperty(proto, 'title', {configurable: true, enumerable: !!own.enumerable,
        get: function () { var t = this.getAttribute(TIP); return t === null ? own.get.call(this) : t; },
        set: function (v) { this.setAttribute(TIP, String(v)); if (this.hasAttribute('title')) this.removeAttribute('title'); }});
    } catch (e2) { return false; }
    return true;
  }
  function tipOf(el) {
    var t = el.getAttribute(TIP);
    return t === null ? (el.getAttribute('title') || '') : t;
  }
  function hasWords(el) { return el.nodeType === 1 && /\S/.test(tipOf(el)); }
  function isHelp(el) { return el.nodeType === 1 && el.hasAttribute(HELP); }
  // The element whose words apply: the nearest one up from the target that has words, or a help dot.
  function holderOf(node) {
    for (var el = node; el && el !== doc; el = el.parentNode) {
      if (el.nodeType === 1 && (isHelp(el) || hasWords(el))) return el;
    }
    return null;
  }
  function dotOf(node) {
    for (var el = node; el && el !== doc; el = el.parentNode) if (el.nodeType === 1 && isHelp(el)) return el;
    return null;
  }
  // A control, or inside one: a native control or its label anywhere up the chain, a control role, a click
  // handler set as a property or an attribute; between the target and the element with the words also a focusable
  // element, and a pointer cursor on the target (the stylesheet marks what is pressable with it). The scene
  // (#viewport, focusable) is above the tiles in it, so a tile of the scene with words still counts as a picture.
  function interactive(target, holder) {
    if (holder && holder.hasAttribute(OWN)) return false;   // an icon with words of its own inside a control
    var inside = true;
    for (var el = target; el && el.nodeType === 1; el = el.parentNode) {
      if (HOVER_MS && el.getAttribute('aria-disabled') === 'true') return false;   // off for now: its words say why
      if (ACTIVE_TAGS[String(el.tagName).toUpperCase()] === 1) return true;
      var role = el.getAttribute('role');
      if (role && ACTIVE_ROLES.test(role)) return true;
      if (typeof el.onclick === 'function' || el.hasAttribute('onclick') || el.hasAttribute('data-act') || el.isContentEditable === true) return true;
      if (inside && el.hasAttribute('tabindex') && el.tabIndex >= 0) return true;
      if (el === holder) inside = false;
    }
    try { return win.getComputedStyle(target).cursor === 'pointer'; } catch (e) { return false; }
  }
  function within(box, node) {
    for (var el = node; el; el = el.parentNode) if (el === box) return true;
    return false;
  }

  // --- A help dot: the rows it gathers ---------------------------------------------------------------------
  function listed(dot) {
    var ids = String(dot.getAttribute(HELP) || '').split(/\s+/), out = [];
    for (var i = 0; i < ids.length; i++) {
      var el = ids[i] ? doc.getElementById(ids[i]) : null;
      if (el && out.indexOf(el) < 0) out.push(el);
    }
    return out;
  }
  // Laid out at all: not hidden, not display:none, not in a closed <details> (the toolbar's “More”).
  function onScreen(el) {
    if (typeof el.getClientRects === 'function') return el.getClientRects().length > 0;
    for (var e = el; e && e.nodeType === 1; e = e.parentNode) if (e.hidden) return false;
    return true;
  }
  function textOf(el) { return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  // The glyph a row starts with, as the element shows itself: its symbol (⇅, ◔), the symbol a drawn icon stands for
  // (data-glyph: the ⌖ switch is an SVG crosshair, 23.09), its accessible name, its first part's caption (the tile's
  // “Collision model”, not the vehicle after it), a short caption (Fit, ● AP 258) or its icon (a shell of the gun panel).
  function glyphOf(el) {
    var t = textOf(el), a = el.getAttribute('aria-label'), img = el.querySelector ? el.querySelector('img') : null;
    var g = el.getAttribute('data-glyph');
    if (g) return g;
    if (t && t.length <= 3 && !img) return t;
    if (a) return a;
    var f = textOf(el.firstElementChild);
    if (f && f.length <= 24) return f;
    if (t && t.length <= 24 && !img) return t;
    return img && img.getAttribute('src') ? img : '';
  }
  // One row (a group) per element the dot lists that is on screen: its own words; for a group without words of its
  // own, the words of its items (the gun's shells, the shell chips); for an element inside one with words (the
  // checkbox of a labelled switch), that one's. Each once.
  // A help dot's group shows the GIST of each control: its heading and the one line under it that says what it
  // does - never the whole tooltip (user 23.09: the ⌖ group read as a wall that opened on the collision model and
  // never said what the switch does). The details are one click away: the dot turns the help mode on.
  function gist(text) {
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l; });
    return lines.length > 1 && !/^\u2022/.test(lines[1]) ? lines[0] + '\n' + lines[1] : lines[0] || '';
  }
  function helpRows(dot) {
    var els = listed(dot), rows = [], seen = [];
    function add(el, holder) {
      if (seen.indexOf(holder) >= 0) return;
      seen.push(holder);
      // the dot's own words whole (a dot that lists itself: its key to the help mode), every other element's gist
      rows.push({glyph: glyphOf(el) || (holder !== el ? glyphOf(holder) : ''), text: holder === dot ? tipOf(holder) : gist(tipOf(holder)), tint: tintOf(holder)});
    }
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!onScreen(el)) continue;
      if (hasWords(el)) { add(el, el); continue; }
      var kids = el.children || [], items = 0;
      for (var k = 0; k < kids.length; k++) if (hasWords(kids[k]) && onScreen(kids[k])) { add(kids[k], kids[k]); items++; }
      if (items) continue;
      for (var up = el.parentNode; up && up.nodeType === 1; up = up.parentNode) if (hasWords(up)) { add(el, up); break; }
    }
    return rows;
  }
  // a dot that lists only itself: its words are the whole help (no "click any of them" under them)
  function ownHelp(dot) { var els = listed(dot); return els.length === 1 && els[0] === dot; }
  function rowsKey(rows) {
    var parts = [];
    for (var i = 0; i < rows.length; i++) {
      var g = rows[i].glyph;
      parts.push((typeof g === 'string' ? g : 'img ' + g.getAttribute('src')) + '\u0001' + rows[i].tint + '\u0001' + rows[i].text);
    }
    return parts.join('\u0002');
  }
  // A help dot stands only while something it explains does: while every element it lists is hidden (the model row
  // with no model on screen), so is the dot. An element counts as hidden when it or a box around it below the one it
  // shares with the dot carries `hidden` (the gun's shells inside the hidden gun panel); a box around both hides the
  // dot with them anyway. No layout is read for it.
  // LIVE, NOT REMEMBERED (24.09): the ids and the boxes around them are looked up again on every pass. Until 0.7.41 the
  // chains of boxes were taken once at start, so a control the page moved later (the toolbar's groups going into its
  // “More” popover and back) or made anew kept a chain of boxes it was no longer in, and the dot stood or vanished by
  // them for good (user 24.09: “the help icons disappeared”). The dots too are taken again on every refresh(), so a
  // dot the page adds later is one of them. The observer follows the `hidden` of the boxes the last pass walked
  // through; app.js calls refresh() once every scene it puts on screen (sceneShown), whatever the observer saw.
  function adopt() {
    var found = doc.querySelectorAll ? doc.querySelectorAll('[' + HELP + ']') : [];
    dots = [];
    for (var i = 0; i < found.length; i++) dots.push(found[i]);
    return present();
  }
  // Stands (and hides) every dot; returns true when the boxes to watch are not the ones watched.
  function present() {
    var walked = [];
    for (var i = 0; i < dots.length; i++) {
      var dot = dots[i], els = listed(dot), on = false;
      if (!within(doc.documentElement, dot)) continue;      // a dot the page has taken away (a popover rebuilt)
      for (var k = 0; k < els.length; k++) {
        var shown = true;
        for (var el = els[k]; el && el.nodeType === 1 && !within(el, dot); el = el.parentNode) {
          if (walked.indexOf(el) < 0) walked.push(el);   // the whole chain, so the watched set stays put
          if (el.hidden) shown = false;
        }
        if (shown) on = true;
      }
      if (dot.hidden === on) dot.hidden = !on;
      if (!on && dot === helpDot) helpOff();                 // its cluster left the screen: so does its help mode
    }
    var same = walked.length === boxes.length;
    for (var b = 0; same && b < walked.length; b++) same = boxes.indexOf(walked[b]) >= 0;
    boxes = walked;
    return !same;
  }

  // --- The one observer ------------------------------------------------------------------------------------
  // Set again whenever the bubble opens or closes: the page's titles, the dots' boxes, and what the bubble shows.
  // A box watched twice keeps the wider watch (the later observe() replaces the earlier one's options).
  function watch() {
    if (!observer) return;
    var pending = observer.takeRecords();
    observer.disconnect();
    observer.observe(doc.documentElement, direct ? TITLES : TITLES_ADDED);
    for (var i = 0; i < boxes.length; i++) observer.observe(boxes[i], HIDDEN);
    if (shownEl && isHelp(shownEl)) for (var els = listed(shownEl), k = 0; k < els.length; k++) observer.observe(els[k], LISTED);
    else if (shownEl) observer.observe(shownEl, WORDS);
    if (pending.length) changed(pending);
  }
  function changed(records) {
    var words = false, hid = false;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === 'childList') { for (var k = 0; k < r.addedNodes.length; k++) parkAll(r.addedNodes[k]); continue; }
      if (r.attributeName === 'title') { if (r.target.getAttribute('title') !== null) park(r.target); }
      else if (r.attributeName === 'hidden') hid = true;
      else words = true;
    }
    if (hid && present()) watch();
    if (!shownEl || !(words || hid)) return;
    if (hid && !onScreen(shownEl)) hide(); else refresh();
  }

  // --- The bubble -----------------------------------------------------------------------------------------
  function build() {
    style = doc.createElement('style');
    style.id = 'page-tip-style';
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);
    bubble = doc.createElement('div');
    bubble.id = 'page-tip';
    bubble.setAttribute('role', 'tooltip');
    bubble.hidden = true;
    (doc.body || doc.documentElement).appendChild(bubble);
  }
  // --- The markup: lines of a title, then their elements ----------------------------------------------------
  // Each non-empty line: {kind: 'h' heading | 'li' item | 'p' paragraph, key, text, gap - an empty line before it}.
  var BULLET = /^•\s*/, SENTENCE = /[.!?]$/, TRIM = /^\s+|\s+$/g;
  // The first line is the heading; a lone line that ends like a sentence is an old one-sentence title, drawn plain.
  // A title of several lines keeps its heading even when a name ends in a full stop ("… wz. 62 P.").
  function parse(text) {
    var src = String(text).split('\n'), out = [], gap = false, lines = 0;
    for (var n = 0; n < src.length && lines < 2; n++) if (src[n].replace(TRIM, '')) lines++;
    for (var i = 0; i < src.length; i++) {
      var s = src[i].replace(TRIM, ''), line;
      if (!s) { gap = out.length > 0; continue; }
      if (BULLET.test(s)) {
        s = s.replace(BULLET, '');
        var at = s.indexOf(': ');
        line = at > 0 ? {kind: 'li', key: s.slice(0, at + 1) + ' ', text: s.slice(at + 2).replace(TRIM, '')} : {kind: 'li', key: '', text: s};
      } else line = {kind: !out.length && (lines > 1 || !SENTENCE.test(s)) ? 'h' : 'p', key: '', text: s};
      line.gap = gap; gap = false;
      out.push(line);
    }
    return out;
  }
  // The colour a heading takes from its element (data-tip-tint): one of the two ring colours, else none.
  function tintOf(el) { var t = el.getAttribute('data-tip-tint'); return t === 'cyan' || t === 'magenta' ? t : ''; }
  function lineOf(l, mark, tint) {
    var div = doc.createElement('div');
    div.className = 'tip-' + l.kind + (l.gap ? ' tip-gap' : '') + (tint && l.kind === 'h' ? ' tip-' + tint : '');
    if (mark) div.appendChild(mark);
    if (l.key) { var k = doc.createElement('b'); tinted(k, l.key); div.appendChild(k); }
    if (l.text) { var s = doc.createElement('span'); tinted(s, l.text); div.appendChild(s); }
    return div;
  }
  // The words "cyan" and "magenta" take their colour; the rest stays plain text (textContent, never markup).
  function tinted(box, text) {
    var re = /(cyan|magenta)/gi, at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) box.appendChild(doc.createTextNode(text.slice(at, m.index)));
      var c = doc.createElement('span'); c.className = 'tip-' + m[1].toLowerCase(); c.textContent = m[0]; box.appendChild(c);
      at = m.index + m[0].length;
    }
    if (at < text.length) box.appendChild(doc.createTextNode(text.slice(at)));
  }
  function squash(s) { return String(s).replace(/\s+/g, ' ').replace(TRIM, '').toLowerCase(); }
  // A title's lines into a box. In a help group the glyph leads the first line - the heading (left out when it only
  // repeats the glyph's caption: Auto-frame) or a lone sentence; before an item it stands on a line of its own.
  function draw(box, text, glyph, tint) {
    var list = parse(text), from = 0;
    if (glyph) {
      var mark = doc.createElement('b'), l0 = list[0], head = {kind: 'h', key: '', text: ''};
      mark.className = 'tip-glyph';
      if (typeof glyph === 'string') mark.textContent = glyph; else mark.appendChild(glyph.cloneNode(false));
      if (l0 && l0.kind !== 'li') {
        from = 1;
        if (!(l0.kind === 'h' && typeof glyph === 'string' && squash(glyph) === squash(l0.text))) head = l0;
      }
      box.appendChild(lineOf(head, mark, tint));
    }
    for (var i = from; i < list.length; i++) box.appendChild(lineOf(list[i], null, tint));
  }
  // The bubble's words: the element's own, or the groups a help dot gathers. 0 - nothing to show, 1 - the bubble
  // already shows exactly this, 2 - written.
  // A hover bubble shows the element's own words in short (a help dot: its own words, not its cluster's).
  function paint(el) {
    var words = hovered ? gist(tipOf(el)) : tipOf(el);
    var rows = !hovered && isHelp(el) ? helpRows(el) : null, tint = rows ? '' : tintOf(el), key = rows ? rowsKey(rows) : (hovered ? 'h' : '') + tint + '\u0001' + words;
    if (!/\S/.test(rows ? key : words)) return 0;
    if (key === shownKey) return 1;
    shownKey = key;
    bubble.textContent = '';
    if (hovered !== bubble.hasAttribute('data-hover')) { if (hovered) bubble.setAttribute('data-hover', ''); else bubble.removeAttribute('data-hover'); }
    if (!rows) {
      if (bubble.hasAttribute('data-help')) bubble.removeAttribute('data-help');
      if (bubble.hasAttribute('data-help-own')) bubble.removeAttribute('data-help-own');
      draw(bubble, words, '', tint);
      return 2;
    }
    bubble.setAttribute('data-help', '');
    if (ownHelp(el)) bubble.setAttribute('data-help-own', ''); else if (bubble.hasAttribute('data-help-own')) bubble.removeAttribute('data-help-own');
    for (var i = 0; i < rows.length; i++) {
      var row = doc.createElement('div');
      row.className = 'tip-row';
      draw(row, rows[i].text, rows[i].glyph, rows[i].tint);
      bubble.appendChild(row);
    }
    return 2;
  }
  function show(el, x, y) {
    if (!hovered) hoverStop();
    shownKey = '';
    if (!paint(el)) { hide(); return false; }
    shownEl = el; anchorX = x; anchorY = y;
    place();
    watch();
    return true;
  }
  // Right of the pointer, to its left when the right edge is near. Below it in the upper half of the window, ABOVE it in
  // the lower half (user 24.09: the characteristics panel's help opened down over the panel itself): there the bubble
  // clears the whole box the element stands in when that box - the nearest absolute or fixed one, a panel at the scene's
  // bottom or a popover - lies in the lower half too, so it covers the empty scene, not the figures around the click.
  // Where it does not fit above, the old rule: below, and above only when the bottom is near.
  function ceiling(el, vh) {
    var top = anchorY - ABOVE;
    for (var e = el; e && e.nodeType === 1 && e !== doc.body; e = e.parentNode) {
      var pos = '';
      try { pos = win.getComputedStyle(e).position || ''; } catch (x) { pos = ''; }
      if (pos !== 'absolute' && pos !== 'fixed') continue;
      var r = typeof e.getBoundingClientRect === 'function' ? e.getBoundingClientRect() : null;
      if (r && r.top >= vh / 2) top = Math.min(top, r.top - ABOVE);
      break;
    }
    return top;
  }
  function place() {
    var root = doc.documentElement;
    var vw = root.clientWidth || win.innerWidth || 0, vh = root.clientHeight || win.innerHeight || 0;
    bubble.style.left = '0px'; bubble.style.top = '0px';
    bubble.hidden = false;
    var w = bubble.offsetWidth, h = bubble.offsetHeight;
    if (hovered) { placeHover(vw, vh, w, h); return; }
    var left = anchorX + GAP_X, top = anchorY + GAP_Y;
    if (left + w > vw - EDGE) left = anchorX - GAP_X - w;
    var up = anchorY > vh / 2 ? ceiling(shownEl, vh) - h : -1;
    if (up >= EDGE) top = up;
    else if (top + h > vh - EDGE) top = anchorY - ABOVE - h;
    left = Math.max(EDGE, Math.min(left, vw - EDGE - w));
    top = Math.max(EDGE, Math.min(top, vh - EDGE - h));
    bubble.style.left = Math.round(left) + 'px';
    bubble.style.top = Math.round(top) + 'px';
  }
  // A hover bubble by its element: under it in the upper half of the window, over it in the lower half, from its near
  // edge; when that box would reach into the middle of the view (the centre 40 % each way) - beside the element instead.
  function placeHover(vw, vh, w, h) {
    var r = shownEl.getBoundingClientRect();
    var left = r.left + r.width / 2 < vw / 2 ? r.left : r.right - w;
    var top = r.top + r.height / 2 < vh / 2 ? r.bottom + NEAR : r.top - NEAR - h;
    function fit() {
      left = Math.max(EDGE, Math.min(left, vw - EDGE - w));
      top = Math.max(EDGE, Math.min(top, vh - EDGE - h));
    }
    function central() { return left < vw * 0.7 && left + w > vw * 0.3 && top < vh * 0.7 && top + h > vh * 0.3; }
    fit();
    if (central()) {
      left = r.left + r.width / 2 < vw / 2 ? r.right + NEAR : r.left - NEAR - w;
      top = r.top + r.height / 2 < vh / 2 ? r.top : r.bottom - h;
      fit();
    }
    bubble.style.left = Math.round(left) + 'px';
    bubble.style.top = Math.round(top) + 'px';
  }
  // New words for the bubble that is up: written at once, placed again once on the next frame however many
  // times the page rewrote them meanwhile.
  function refresh() {
    var done = paint(shownEl);
    if (!done) { hide(); return; }
    if (done === 1 || placeQueued) return;
    placeQueued = true;
    (win.requestAnimationFrame || function (fn) { return win.setTimeout(fn, 16); })(function () {
      placeQueued = false;
      if (shownEl) place();
    });
  }
  function hide() {
    if (!shownEl) return false;
    shownEl = null; shownKey = ''; hovered = false;
    bubble.hidden = true;
    watch();
    return true;
  }
  // Where the bubble of a click opens: at the pointer; a click from the keyboard has none - by the element then.
  function pointOf(e, el) {
    var x = e.clientX || 0, y = e.clientY || 0;
    if (!x && !y && typeof el.getBoundingClientRect === 'function') { var r = el.getBoundingClientRect(); x = r.left; y = r.top; }
    return [x, y];
  }

  // --- The help mode --------------------------------------------------------------------------------------
  function helpOn(dot, at) {
    if (!show(dot, at[0], at[1])) return;                 // nothing of its cluster on screen: no mode
    if (helpDot && helpDot !== dot) helpDot.removeAttribute('data-open');
    helpDot = dot;
    dot.setAttribute('data-open', '');
    if (!doc.documentElement.hasAttribute(MODE)) doc.documentElement.setAttribute(MODE, '');
  }
  function helpOff() {
    if (!helpDot) return;
    helpDot.removeAttribute('data-open');
    helpDot = null;
    doc.documentElement.removeAttribute(MODE);
    hide();
  }
  function dotPressed(dot, at) { if (dot === helpDot) helpOff(); else helpOn(dot, at); }
  // A press in the mode: a dot - its own cluster (or, the lit one, the end of the mode); anything with words - its
  // words (the same element again - closed, the mode stays); a place with none - the end of the mode.
  function helpPress(e) {
    var t = e.target, dot = dotOf(t), at = pointOf(e, t);
    if (dot) { dotPressed(dot, at); return; }
    var el = holderOf(t);
    if (el && el === shownEl) { hide(); return; }
    if (!el || !show(el, at[0], at[1])) helpOff();
  }

  // --- The events -----------------------------------------------------------------------------------------
  // THE HELP MODE'S PRESS, taken whole in the window's capture phase and stopped with its default. Outside the mode
  // every one of these returns at once.
  function take(e) {
    var type = e.type;
    if (type === 'pointerdown') { eatDouble = false; pressed = !!helpDot && e.isTrusted !== false; }
    if (type === 'dblclick' ? !(eatDouble || helpDot) : !pressed) return;
    e.preventDefault();
    e.stopPropagation();
    if (type === 'pointerdown') { if (!e.button) helpPress(e); }
    else if (type === 'click') { pressed = false; eatDouble = true; }
  }
  // Outside the mode: a press anywhere but on the words shown closes them (a control inside them too); the scene's
  // own drag goes on untouched - nothing here is ever stopped or prevented.
  function down(e) {
    hoverStop();
    if (hovered) { hide(); return; }
    if (shownEl && !(within(shownEl, e.target) && !interactive(e.target, shownEl))) hide();
  }
  // A click on an element with words that does nothing else shows them, a second one closes them; a click on a
  // dot (or a key on it, in the mode too) turns the help mode on or off.
  function clicked(e) {
    if (e.isTrusted === false) return;                    // the page's own el.click()
    var t = e.target, dot = dotOf(t);
    if (dot) { dotPressed(dot, pointOf(e, dot)); return; }
    if (helpDot) return;                                  // a key in the mode: the control acts, as keys always do
    var el = holderOf(t);
    if (!el || interactive(t, el)) return;
    if (el.hasAttribute(OWN)) e.stopPropagation();        // the control around the icon keeps out of it
    if (el === shownEl) { hide(); return; }
    var at = pointOf(e, el);
    show(el, at[0], at[1]);
  }
  // Escape ends the mode, or closes the bubble - and is then the bubble's alone: a popover under it stays open.
  function key(e) {
    hoverStop();
    if (hovered) { hide(); if (e.key === 'Escape' || e.key === 'Esc') e.stopPropagation(); return; }
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    if (helpDot) helpOff(); else if (!hide()) return;
    e.stopPropagation();
  }
  function away() { hoverStop(); hide(); }

  // --- The delayed hover (HOVER_MS, a page's opt-in) -------------------------------------------------------
  function hoverStop() {
    if (hoverTimer) win.clearTimeout(hoverTimer);
    hoverTimer = 0; hoverEl = null;
  }
  function hoverShow() {
    var el = hoverEl;
    hoverTimer = 0; hoverEl = null;
    if (!el || helpDot || shownEl || !within(doc.documentElement, el) || !onScreen(el)) return;
    hovered = true;
    if (!show(el, hoverX, hoverY)) hovered = false;
  }
  // The pointer resting: the same element, moved less than STILL px since the wait began.
  function moved(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (e.buttons || helpDot || (shownEl && !hovered)) { hoverStop(); return; }
    var el = holderOf(e.target);
    if (hovered) { if (el === shownEl) return; hide(); }
    if (el && el === hoverEl && Math.abs(e.clientX - hoverX) < STILL && Math.abs(e.clientY - hoverY) < STILL) return;
    if (el && e.target === hoverNo) return;              // the same clickable thing: already known to show nothing
    hoverStop();
    hoverNo = null;
    if (!el || !/\S/.test(tipOf(el))) return;
    // a clickable thing: no bubble on hover (its words: the help mode); remembered by its target, so a pointer moving
    // over it reads no style again
    if (interactive(e.target, el)) { hoverNo = e.target; return; }
    hoverEl = el; hoverX = e.clientX; hoverY = e.clientY;
    hoverTimer = win.setTimeout(hoverShow, HOVER_MS);
  }
  function outOf(e) { if (!e.relatedTarget) { hoverStop(); if (hovered) hide(); } }
  function wheel() { hoverStop(); if (hovered) hide(); }

  build();
  direct = takeTitle();
  parkAll(doc.documentElement);
  adopt();
  watch();
  for (var p = 0; p < PRESS.length; p++) win.addEventListener(PRESS[p], take, TAKE);
  doc.addEventListener('pointerdown', down, PASSIVE);
  doc.addEventListener('click', clicked, PASSIVE);
  doc.addEventListener('keydown', key, PASSIVE);
  doc.addEventListener('scroll', away, PASSIVE);
  if (HOVER_MS) {
    doc.addEventListener('pointermove', moved, PASSIVE);
    doc.addEventListener('mouseout', outOf, PASSIVE);
    doc.addEventListener('wheel', wheel, PASSIVE);
  }
  // The window's own resize and blur only: in the capture phase every control losing focus would close the bubble.
  win.addEventListener('resize', away);
  win.addEventListener('blur', away);
  // refresh(): the page has put another scene on screen (app.js sceneShown) - the dots are taken and stood again.
  win.BullbaTips = {close: function () { helpOff(); hide(); }, refresh: function () { if (adopt()) watch(); }};
})();
