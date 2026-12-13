/* BACKLOG 177 (the user 13.12, build 1.50): the Target group's spall-protection switches (Liner / Field mod. / Driver
   skill) showed for a shell they do not apply to and vanished at his first pick, never to come back. Their visibility
   (app.js modsVisible) read the shell drawn BEFORE the one updateShell was setting. This test runs the page's own
   updateShell, modsVisible, buildTargetMods and syncTargetMods (cut out of web/app.js as they stand) and the real
   web/modifiers.js group, with everything else of the page stubbed. No browser. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'web/app.js'), 'utf8');

// A function of app.js at its top level of the module (two spaces in), up to its closing brace at the same depth.
function cut(name) {
  const at = app.indexOf('\n  function ' + name + '(');
  assert.ok(at >= 0, 'app.js has no function ' + name);
  const end = app.indexOf('\n  }\n', at);
  return app.slice(at, end + 4);
}

// ---- a DOM just big enough for web/modifiers.js and the ids these functions touch --------------------------------
function El(tag) {
  this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this.hidden = false;
  this.attrs = {}; this.style = {}; this.title = ''; this.textContent = ''; this.value = ''; this.open = false;
  this.offsetWidth = 120; this.id = ''; this.className = '';
  const self = this;
  this.classList = {toggle: function () {}, add: function () {}, remove: function () {}, contains: function () { return false; }};
  this.setAttribute = function (k, v) { self.attrs[k] = String(v); };
  this.getAttribute = function (k) { return k in self.attrs ? self.attrs[k] : null; };
  this.removeAttribute = function (k) { delete self.attrs[k]; };
  this.replaceChildren = function () { self.children = []; };
}
El.prototype.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; };
El.prototype.removeChild = function (c) { this.children = this.children.filter(function (x) { return x !== c; }); c.parentNode = null; return c; };
El.prototype.insertBefore = function (c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, c); return c; };
function all(el, out) { out = out || []; el.children.forEach(function (c) { out.push(c); all(c, out); }); return out; }
const document = {createElement: function (t) { return new El(t); }, querySelectorAll: function () { return []; }, activeElement: null};
const window = {};
new Function('window', 'document', fs.readFileSync(path.join(root, 'web/modifiers.js'), 'utf8'))(window, document);

const ids = {};
function $(id) { if (!ids[id]) { ids[id] = new El('div'); ids[id].id = id; } return ids[id]; }
$('target-mods-slot').hidden = true;
$('armor-mode').value = 'damage';
$('shell-choice').value = 'saved:0';
$('penetration').value = '100'; $('caliber').value = '152'; $('alpha').value = '';

// Shells as the page's shellAt hands them: HE with spall damage (modern), and AP.
const HE = {kind: 'HIGH_EXPLOSIVE', penetration: 100, randomization: .25, alpha: 700, spallDamage: 350, mechanics: 'MODERN'};
const AP = {kind: 'ARMOR_PIERCING', penetration: 300, randomization: .25, alpha: 700, spallDamage: null};
let next = HE, shellCalls = 0;
const viewer = {shell: null, configure: function (shell) { this.shell = shell; }};

const scope = {
  $: $, document: document, window: window, ModifierGroup: window.ModifierGroup, viewer: viewer,
  candidates: [{kind: 'HIGH_EXPLOSIVE', penetration100: 100, caliber: 152, alpha: 700}], activeHit: {target: {type: 'ussr:R1_T', linerFactor: 0}},
  shotContext: null, shellAssumed: -1, shellAssumedNotes: [], sceneBuild: false, manualPen: '', manualAlpha: '',
  shellAt: function () { shellCalls++; return Object.assign({}, next); },
  modelOnScreen: function () { return true; },
  shotRange: function () { return 100; }, manualPool: function () { return []; }, ownGunScene: function () { return false; },
  node: function (t, text) { const e = new El(t); if (text !== undefined) e.textContent = text; return e; },
  scheduleLayout: function () {}, layoutMods: function () {}, staleEstimate: function () {}, shotStats: function () {},
  updateAim: function () {}, paintFun: function () {}, ttxShellChanged: function () {}, linerFactor: function () { return 1; },
  LAYOUT_MODS: 4,
  targetMods: null, modsState: {}, modsType: '', modsRecorded: 0, damageView: false   // app.js's own declarations of them
};
const PASS = ['Math', 'Number', 'String', 'Object', 'Array', 'JSON', 'isFinite', 'Boolean', 'undefined', 'NaN', 'Infinity'];
const store = new Proxy(scope, {
  has: function (t, k) { return typeof k === 'string' && PASS.indexOf(k) < 0; },
  get: function (t, k) {
    if (k === Symbol.unscopables) return undefined;
    if (k in t) return t[k];
    return function () {};   // any other page function: a no-op
  },
  set: function (t, k, v) { t[k] = v; return true; }
});
const src = ['modsDefaults', 'modsFactor', 'buildTargetMods', 'syncTargetMods', 'modsVisible', 'updateShell'].map(cut).join('\n');
const page = new Function('scope', 'with (scope) {' + src + '\nreturn {buildTargetMods: buildTargetMods, syncTargetMods: syncTargetMods, updateShell: updateShell};}')(store);

page.buildTargetMods();
page.syncTargetMods(scope.activeHit);
scope.modsType = 'ussr:R1_T';
const group = scope.targetMods;
assert.ok(group && group.element, 'the Target group was built');
const slot = $('target-mods-slot');
let failures = 0, cases = 0;
function expect(what, want) {
  cases++;
  const shown = !slot.hidden;
  if (shown !== want) { failures++; console.log('FAIL ' + what + ': the group is ' + (shown ? 'shown' : 'hidden')); }
}

// The case: HE drawn in the damage display -> the group; another shell -> gone at once; HE again -> back at once.
next = HE; page.updateShell(); expect('HE in the damage display', true);
next = AP; page.updateShell(); expect('AP put on: the switches do nothing for it, hidden at once', false);
next = HE; page.updateShell(); expect('HE put on again: shown at once, not one change late', true);
// Picks inside the group: each goes through the group's onChange (updateShell), the group stays every time.
const buttons = all(group.element).filter(function (e) { return e.tagName === 'BUTTON'; });
assert.ok(buttons.length >= 7, 'the group has its switches');
[1, 2, 0, 4, 3, 6, 5].forEach(function (i) {
  buttons[i].onclick();
  expect('pick ' + (buttons[i].textContent) + ' with HE: the group stays', true);
});
assert.ok(Number(scope.modsState['ussr:R1_T'].liner) > 0, 'the picks are kept for the target type');
// The pick that came after a shell change (his case: the switches still up for a shell they no longer applied to).
next = AP; page.updateShell(); expect('AP after the picks: hidden', false);
// Chance display: the switches change nothing there.
next = HE; $('armor-mode').value = 'chance'; page.updateShell(); expect('chance display: hidden', false);
$('armor-mode').value = 'damage'; page.updateShell(); expect('damage display again: shown', true);

// The collapsed form says whose it is: the button carries the group's caption, "Target", not a bare "Modifiers".
const summary = all(group.element).filter(function (e) { return e.tagName === 'SUMMARY'; })[0];
cases++;
const label = summary ? summary.textContent : '';
if (label !== 'Target') { failures++; console.log('FAIL the collapsed button reads "' + label + '", not "Target"'); }
// Its words for the help mode: a title, one sentence of what the switches do, then points (tooltips.js markup).
cases++;
const lines = String(group.element.title).split('\n');
if (!(lines.length >= 3 && !/[.!?]$/.test(lines[0]) && /HE/.test(lines[1]) && /damage/.test(lines[1]) && /without (a )?penetration/.test(lines[1]) && /target takes/.test(lines[1])
      && /\.$/.test(lines[1]) && lines.slice(2).every(function (l) { return l.indexOf('• ') === 0; }))) {
  failures++; console.log('FAIL the help words are not title; one sentence on the HE damage; points:\n' + group.element.title);
}

console.log('target modifiers: ' + (cases - failures) + ' of ' + cases + ' cases pass');
process.exit(failures ? 1 : 0);
