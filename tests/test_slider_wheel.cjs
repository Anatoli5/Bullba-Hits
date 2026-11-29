// The wheel and the arrows over a slider, one handler for both pages (web/slider-wheel.js, 28.11.2026): a notch is one wheel
// event whatever its delta and moves the control exactly one step of its own, held to min..max, through the control's own
// 'input' (once a frame) and one 'change' when the turn is over; the page neither scrolls nor zooms under it. A control
// marked data-wheel="off" and one the page turns itself (`own`) are left alone. And the replay player: its camera keys are
// W/A/S/D and R/F only (no arrows, nothing prevents an arrow's default), it loads the handler, and its sliders take Bullba
// Hits' gold. 28.11 after 1.38 (the user, for a fine moment): the replay's time bar takes the wheel - a notch is 0.1 s of
// battle time from the page's clock (`live`), its 'input' at once -, and the speed buttons (data-wheel="choice") - a
// notch clicks the next faster (wheel up) or slower one.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }
const W = require(path.join(__dirname, '..', 'web', 'slider-wheel.js'));

function harness(own, live) {
  const listeners = {}, timers = [], frame = { fn: null, wanted: false };
  const doc = { activeElement: null, addEventListener(n, fn) { (listeners[n] = listeners[n] || []).push(fn); } };
  function Ev(type) { this.type = type; }
  const win = { Event: Ev, setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout(id) { timers[id - 1] = null; } };
  const f = { task(slot, name, fn) { frame.fn = fn; return { want() { frame.wanted = true; }, cancel() { frame.wanted = false; } }; } };
  const api = W.install(doc, win, { frame: f, own, live });
  return {
    api, doc,
    fire(n, e) { (listeners[n] || []).forEach((fn) => fn(e)); return e; },
    wheel(target, deltaY, deltaMode) {
      return this.fire('wheel', { target, deltaY, deltaX: 0, deltaMode: deltaMode || 0, prevented: false, stopped: false,
        preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } });
    },
    key(key, target) {
      return this.fire('keydown', { key, target: target || {}, prevented: false, stopped: false,
        preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } });
    },
    frame() { if (frame.wanted) { frame.wanted = false; frame.fn(); } },
    timersDue() { const t = timers.splice(0); t.forEach((fn) => fn && fn()); }
  };
}
function slider(o) {
  const el = Object.assign({ type: 'range', min: '0', max: '100', step: '1', value: '50', disabled: false, readOnly: false, attrs: {}, events: [],
    getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; },
    dispatchEvent(e) { this.events.push(e.type); return true; } }, o);
  return el;
}

// one notch, one step, whatever the delta
let h = harness(), s = slider();
[[-100, 0], [-3, 0], [-300, 0], [-1, 1], [-53, 0], [-20, 0]].forEach(([d, m], i) => {
  const e = h.wheel(s, d, m);
  ok(String(s.value) === String(51 + i) && e.prevented && e.stopped, 'a notch of delta ' + d + ' (mode ' + m + ') is one step, kept from the page', s.value);
});
h.wheel(s, 100);
ok(s.value === '55', 'the other way one step back', s.value);
ok(s.events.length === 0, 'the input waits for the frame', s.events);
h.frame();
ok(s.events.join() === 'input', 'one input on the frame', s.events);
h.timersDue();
ok(s.events.join() === 'input,change', 'and one change when the turn is over', s.events);
ok(!h.api.turning(), 'the turn is over');

// held to min..max, on its own grid
h = harness(); s = slider({ min: '0', max: '1', step: '0.1', value: '0.9' });
h.wheel(s, -100); h.wheel(s, -100);
ok(s.value === '1', 'held to its max', s.value);
h.wheel(s, 100); h.wheel(s, 100); h.wheel(s, 100);
ok(s.value === '0.7', 'a step below one whole stays on its grid', s.value);
s.value = '0'; h.wheel(s, 100);
ok(s.value === '0', 'held to its min', s.value);
ok(W.stepped(slider({ value: '100' }), 1) === null, 'no move at the end: null');

// left alone: away from a slider, marked off, disabled, an empty number box; the page's own
h = harness();
let e = h.wheel({ parentNode: null }, -100);
ok(!e.prevented && !e.stopped, 'a wheel away from any slider is left to the page');
const bar = slider({ attrs: { 'data-wheel': 'off' } });
e = h.wheel(bar, -100);
ok(bar.value === '50' && !e.prevented, 'a slider marked data-wheel="off" (the time bar) is left to the page');
const dead = slider({ disabled: true });
e = h.wheel(dead, -100);
ok(dead.value === '50' && !e.prevented, 'a disabled slider takes nothing');
const empty = slider({ type: 'number', value: '' });
ok(!h.wheel(empty, -100).prevented, 'an empty number box is left to the page');
const inner = { parentNode: slider() };
h.wheel(inner, -100);
ok(inner.parentNode.value === '51', 'a target inside a slider steps that slider');
const seen = [];
h = harness((el, ev, dir) => { seen.push([el.id, dir]); return el.id === 'camera'; });
const cam = slider({ id: 'camera' });
e = h.wheel(cam, -100);
ok(cam.value === '50' && e.prevented && seen[0][1] === 1, 'a control the page turns itself is handed over, still kept from the page', seen);
const plain = slider({ id: 'plain' });
h.wheel(plain, 100);
ok(plain.value === '49', 'and every other is stepped here', plain.value);

// the arrows over a hovered slider: one step, an immediate input and change; a focused one is the browser's
h = harness(); s = slider();
h.fire('pointerover', { target: s });
e = h.key('ArrowUp');
ok(s.value === '51' && s.events.join() === 'input,change' && e.prevented && e.stopped, 'an arrow over a slider steps it at once', s.events);
h.key('ArrowLeft');
ok(s.value === '50', 'and back', s.value);
h.doc.activeElement = s;
h.key('ArrowUp');
ok(s.value === '50', 'a focused slider is left to the browser', s.value);
h.doc.activeElement = null;
h.fire('pointerout', { target: s });
h.key('ArrowUp');
ok(s.value === '50', 'nothing once the pointer has left it', s.value);

// a control whose value is the page's clock (`live`): each notch starts from that clock, its input and change at once
{
  let clock = 123.4567;
  const bar = slider({ id: 'slider', min: '0', max: '600', step: '0.1', value: '120' });
  h = harness(null, (el) => (el.id === 'slider' ? clock : null));
  e = h.wheel(bar, -100);
  ok(bar.value === '123.6' && e.prevented && bar.events.join() === 'input,change', 'a notch up from the clock 123.4567: onto the 0.1 s grid of the bar, 123.6 (a range holds only its grid), its input at once', { v: bar.value, ev: bar.events });
  clock = +bar.value; h.wheel(bar, -100); clock = +bar.value;
  ok(bar.value === '123.7', 'the next notch 0.1 s on', bar.value);
  h.wheel(bar, 100); clock = +bar.value; h.wheel(bar, 100); clock = +bar.value; h.wheel(bar, 100);
  ok(bar.value === '123.4', 'and back 0.1 s a notch', bar.value);
  clock = 600; ok(h.wheel(bar, -100).prevented && bar.value === '600', 'held to the end of the battle', bar.value);
  const other = slider({ id: 'other' }); h.wheel(other, -100);
  ok(other.value === '51' && other.events.length === 0, 'a control the clock does not own keeps its input on the frame', other.events);
}
// a row of choice buttons (the replay's speed): a notch clicks the next (wheel up) or previous one after the pressed one
{
  const parent = { children: [] };
  const btn = (v, on) => ({ tagName: 'BUTTON', v, clicks: 0, disabled: false, parentNode: parent, attrs: { 'data-wheel': 'choice' },
    classList: { on, contains(c) { return c === 'on' && this.on; } }, getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; },
    click() { this.clicks++; parent.children.forEach((x) => { x.classList.on = x === this; }); } });
  const play = { tagName: 'BUTTON', parentNode: parent, getAttribute: () => null, classList: { contains: () => false } };
  const row = ['0.125', '0.25', '0.5', '1', '2', '4', '8'].map((v) => btn(v, v === '1'));
  parent.children = [play].concat(row);
  const now = () => row.filter((b) => b.classList.on).map((b) => b.v).join();
  ok(W.control(row[0]) === row[0] && W.control(play) === null, 'a speed button is a wheel control, the play button is not');
  h = harness();
  e = h.wheel(row[0], -100);
  ok(now() === '2' && row[4].clicks === 1 && e.prevented && e.stopped, 'over any of them, wheel up: the next faster speed, by its own click', now());
  h.wheel(row[6], 100); h.wheel(row[6], 100); h.wheel(row[6], 100);
  ok(now() === '0.25', 'wheel down: slower, one a notch', now());
  h.wheel(row[0], 100); h.wheel(row[0], 100); h.wheel(row[0], 100);
  ok(now() === '0.125' && row[0].clicks === 1, 'held at the slowest: no click past it', now());
  ok(W.chosen(row[0], -1) === null && W.chosen(row[0], 1) === row[1], 'chosen: null at an end, the next one otherwise');
  row.forEach((b) => { b.classList.on = false; });
  ok(W.chosen(row[3], 1) === null, 'none pressed: nothing chosen');
  row[6].classList.on = true;
  h.fire('pointerover', { target: row[2] }); h.doc.activeElement = row[2];
  h.key('ArrowLeft');
  ok(now() === '4', 'an arrow over a hovered speed button, even a focused one, steps it too', now());
  h.doc.activeElement = null;
}

// the replay player
const root = path.join(__dirname, '..', 'web');
const pb = fs.readFileSync(path.join(root, 'playback', 'playback.js'), 'utf8');
const a = pb.indexOf('  var CAMERA_KEYS'), b = pb.indexOf('  // end camera keys', a);
ok(a > 0 && b > a, 'the camera keys found in playback.js');
const keysSrc = pb.slice(a, b);
const box = {};
new Function('box', keysSrc.split('\n')[0] + '\nbox.k = CAMERA_KEYS;')(box);
ok(Object.keys(box.k).sort().join() === 'KeyA,KeyD,KeyF,KeyR,KeyS,KeyW', 'the camera keys are W A S D R F', Object.keys(box.k));
ok(!/Arrow|Numpad/.test(keysSrc.replace(/\/\/.*$/gm, '')), 'no arrow or numpad key in the camera keys\' code');
ok(!/keys\.Arrow/.test(pb), 'keyMove reads no arrow');
const html = fs.readFileSync(path.join(root, 'playback.html'), 'utf8');
ok(html.indexOf('<script src="slider-wheel.js"></script>') > 0 && html.indexOf('<script src="slider-wheel.js"></script>') < html.indexOf('<script src="playback/playback.js"></script>'),
   'playback.html loads the shared handler before playback.js');
ok(/<input type="range" id="slider" min="0" max="1000" step="0\.1" value="0">/.test(html), 'the time bar takes the wheel: not marked off, its step 0.1 s');
const speeds = [...html.matchAll(/<button data-wheel="choice" data-speed="([^"]*)"/g)].map((m) => +m[1]);
ok(speeds.length === 7 && speeds.every((v, i) => !i || v > speeds[i - 1]) && (html.match(/data-speed=/g) || []).length === 7, 'the seven speed buttons, all one choice row, slowest first (wheel up = faster)', speeds);
const lb = {}; new Function('box', 'var t = 42.25;\n' + pb.slice(pb.indexOf('  function wheelLive'), pb.indexOf('\n', pb.indexOf('  function wheelLive'))) + '\nbox.f = wheelLive;')(lb);
ok(lb.f({ id: 'slider' }) === 42.25 && lb.f({ id: 'rng-grain' }) === null, 'playback.js wheelLive: the time bar\'s value is the clock t');
ok(/BullbaSliderWheel\.install\(document, window, \{ frame: window\.BullbaFrame, live: wheelLive \}\)/.test(pb), 'the player installs the handler with its clock');
ok(/\$\('slider'\)\.oninput = function \(\) \{ t = \+this\.value; \};/.test(pb), 'the wheel\'s input reaches the drag\'s own path');
ok(/input\[type=range\] \{ accent-color:var\(--gold\); \}/.test(html), 'every replay slider takes --gold');
ok(/--gold:#/.test(fs.readFileSync(path.join(root, 'rows.css'), 'utf8')) && html.indexOf('href="rows.css"') > 0, '--gold has its one owner, rows.css, loaded by the player');
const index = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
ok(index.indexOf('src="web/slider-wheel.js"') > 0 && index.indexOf('src="web/slider-wheel.js"') < index.indexOf('src="web/app.js"'), 'Viewer.html loads the same handler before app.js');

// 29.11 (the user): the wheel over a drop-down picks its next option (wheel down = the next one down the list, as a native
// select's own keys go) or the previous one (wheel up); no wrap at the ends; disabled options and a disabled, hidden or
// data-wheel="off" select are passed over; the control's own 'change' (after an 'input', as a pick by hand), the page kept
{
  const sel = (o) => Object.assign({ tagName: 'SELECT', type: 'select-one', disabled: false, hidden: false, multiple: false, attrs: {}, events: [], selectedIndex: 0,
    options: [{ value: 'a' }, { value: 'b', disabled: true }, { value: 'c' }, { value: 'd' }],
    getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; },
    dispatchEvent(e) { this.events.push(e.type + ':' + this.options[this.selectedIndex].value); return true; } }, o);
  const h = harness(), s = sel();
  let e = h.wheel(s, 100);
  ok(s.selectedIndex === 2 && e.prevented && e.stopped, 'wheel down: the next option down, a disabled one passed over, the page kept', s.selectedIndex);
  ok(s.events.join() === 'input:c,change:c', 'its own input and change at once', s.events);
  h.wheel(s, 100); h.wheel(s, 100);
  ok(s.selectedIndex === 3 && s.events.length === 4, 'held at the last option: no wrap, nothing fired', s.events);
  h.wheel(s, -100);
  ok(s.selectedIndex === 2, 'wheel up: the previous option', s.selectedIndex);
  h.wheel(s, -100);
  ok(s.selectedIndex === 0, 'up past the disabled one to the first', s.selectedIndex);
  e = h.wheel(s, -100);
  ok(s.selectedIndex === 0 && e.prevented, 'at the first: nothing moves, the page still kept', s.selectedIndex);
  for (const o of [{ disabled: true }, { hidden: true }, { multiple: true }, { attrs: { 'data-wheel': 'off' } }]) {
    const t = sel(o), w = h.wheel(t, 100);
    ok(t.selectedIndex === 0 && !w.prevented && t.events.length === 0, 'left alone: ' + JSON.stringify(o), t.events);
  }
  ok(W.control({ tagName: 'OPTION', parentNode: s }) === s, 'the pointer over an option of it counts as over the select');
}
console.log('slider wheel: ' + checks + ' checks passed');
