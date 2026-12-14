// THE SHELL BLOCK IN THE SHOOTER'S ROW (BACKLOG 175, the user 13.12, agreed on outputs/preview/header.html): the heading's
// shell chips left; the shooter's shell icons are the switches of the shown shell, ALL the shown hit's shooter's shells,
// with the emulation or without it (before: only the emulated gun's, only while the emulation ran), wearing the chips'
// marks as a badge; the line after them names the chosen shell and ends in one kind sign; a kind picked there makes a
// "Manual <kind>" shell, an icon picked afterwards brings the real shell back.
// Run on the REAL app.js functions (gunShellFlags, paintGunShells, shellIconTitle, selectShell, penLabel, updateShell,
// shellLineWords, paintShellLine and the kind buttons' handler), web/hit-rows.js shellTile and web/shot-shell.js marks,
// over a stub DOM. The case: the preview's own sample - a T-34-85's D-5T gun (UBR-365K AP 144, UBR-365P APCR 194, O-365K
// HE 43; figures as the garage gives them) - embedded here, as the vehicle file of that tank is in the local fixtures only.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const APP = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8'), HTML = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
let passed = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); passed++; }

// ---- the markup: the block in the shooter's row, no chips, the kinds behind one sign ------------------------------------
const row = HTML.slice(HTML.indexOf('<div class="shooter-row">'), HTML.indexOf('<div id="pose-info"'));
ok(!/id="shell-quick"/.test(HTML) && !/class="shell-fields"/.test(HTML), 'the heading\'s chips and shell fields are gone');
for (const id of ['aim-gun-shells', 'shell-name', 'shell-kind', 'shell-types', 'penetration', 'caliber', 'alpha', 'shell-choice'])
  ok(row.indexOf('id="' + id + '"') > 0, '#' + id + ' stands in the shooter\'s row');
ok(row.indexOf('id="aim-gun-shells"') < row.indexOf('id="shell-name"') && row.indexOf('id="shell-name"') < row.indexOf('id="shell-kind"')
  && row.indexOf('id="shell-kind"') < row.indexOf('id="shell-line"'), 'line 1: icons, marking, kind sign; line 2: the figures');
ok(/<details id="shell-kind-menu" class="toolbar-more shell-kind-menu">/.test(row) && !/<div id="aim-gun"[^>]*hidden/.test(row), 'the kinds open from one sign (the page\'s popover); the block is not hidden by default');
ok(/<div class="viewport-tiles"><button type="button" class="help-dot circle-help"/.test(HTML), 'the circle tiles\' ? stands beside the tiles it explains');

// ---- a stub DOM ---------------------------------------------------------------------------------------------------------
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.style = {}; this._text = ''; this.value = ''; this.className = ''; this.hidden = false; this.title = ''; this.classList = {toggle() {}, add() {}, remove() {}}; }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  replaceChildren() { this.children = [].slice.call(arguments); this._text = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); } set textContent(v) { this.children = []; this._text = String(v); }
  get firstChild() { return this.children[0] || null; }
  querySelector(sel) { const c = /^\.([\w-]+)$/.exec(sel); const all = (n) => n.children.reduce((a, x) => a.concat([x], all(x)), []); return all(this).filter((e) => c && e.className.split(' ').indexOf(c[1]) >= 0)[0] || null; }
}
const byId = {};
const $ = (id) => byId[id] || (byId[id] = new El('div'));
const document = {
  createElement: (t) => new El(t), createTextNode: (t) => { const n = new El('#text'); n._text = t; n.nodeValue = t; return n; },
  querySelectorAll(sel) {
    if (sel === '[data-shell]') return $('aim-gun-shells').children.filter((b) => b.dataset.shell);
    if (sel === '#shell-types [data-kind]') return $('shell-types').children;
    return [];
  }
};
['ARMOR_PIERCING', 'ARMOR_PIERCING_CR', 'HOLLOW_CHARGE', 'HIGH_EXPLOSIVE'].forEach((k) => { const b = new El('button'); b.dataset.kind = k; $('shell-types').appendChild(b); });
$('armor-mode').value = 'chance'; $('palette').value = 'gradient'; $('shell-kind-menu').open = true;
const box = {window: {}, document};
vm.runInNewContext(fs.readFileSync(path.join(WEB, 'hit-rows.js'), 'utf8'), box);
vm.runInNewContext(fs.readFileSync(path.join(WEB, 'shot-shell.js'), 'utf8'), box);
const Rows = box.window.BullbaRows, BullbaShotShell = box.window.BullbaShotShell;

const SHELLS = [{kind: 'ARMOR_PIERCING', name: 'UBR-365K', penetration100: 144, caliber: 85, alpha: 160},
  {kind: 'ARMOR_PIERCING_CR', name: 'UBR-365P', penetration100: 194, caliber: 85, alpha: 160},
  {kind: 'HIGH_EXPLOSIVE', name: 'O-365K', penetration100: 43, caliber: 85, alpha: 280}];
const NAMES = ['shellNames', 'candidates', 'activeHit', 'shotContext', 'shellAssumed', 'shellAssumedWhy', 'shellAssumedNotes', 'manualPen', 'manualAlpha'];
const src = [
  'var shellNames={ARMOR_PIERCING:"AP",ARMOR_PIERCING_CR:"APCR",HOLLOW_CHARGE:"HEAT",HIGH_EXPLOSIVE:"HE"};',
  'var candidates=SHELLS,activeHit={points:[{caliber:85}]},shotContext={index:0,choices:SHELLS,gunNotes:[],source:"",kind:"ARMOR_PIERCING"},shellAssumed=-1,shellAssumedWhy="",shellAssumedNotes=[],manualPen="",manualAlpha="";',
  'var viewer=null,damageView=false,shellGroup=$("shell-line"),scheduled=0,LAYOUT_POSE=1,LAYOUT_TTX=2;',
  'function scheduleLayout(){scheduled++;} function staleEstimate(){} function modsVisible(){} function shotStats(){} function updateAim(){} function paintFun(){} function ttxShellChanged(){}',
  'function shotRange(){return 100;} function manualPool(){return SHELLS;} function manualDamageFrom(){return SHELLS[0];} function ownGunScene(){return false;}',
  'function shellAt(c,choice,pen,cal){return {penetration:pen,randomization:.25,alpha:c?c.alpha:160};}',
  takeFunction(APP, 'node'), takeFunction(APP, 'tipJoin'), takeFunction(APP, 'shellIconTitle'), takeFunction(APP, 'gunShellFlags'), takeFunction(APP, 'paintGunShells'),
  takeFunction(APP, 'penLabel'), takeFunction(APP, 'selectShell'), takeFunction(APP, 'updateShell'), takeFunction(APP, 'shellLineWords'), takeFunction(APP, 'paintShellLine'),
  // the kind buttons' own handler, as app.js installs it
  /  document\.querySelectorAll\('#shell-types \[data-kind\]'\)\.forEach\(function\(b\)\{b\.onclick=[^\n]*\n/.exec(APP)[0],
  'return {paint:paintGunShells,select:selectShell,state:function(){return {manualPen:manualPen};}};'
].join('\n');
const page = new Function('$', 'document', 'Rows', 'BullbaShotShell', 'ArmorShotContext', 'SHELLS', src)($, document, Rows, BullbaShotShell, {}, SHELLS);
const line = () => ({name: $('shell-name').textContent, kind: $('shell-kind').textContent, pen: String($('penetration').value), cal: String($('caliber').value), alpha: String($('alpha').value)});
const icons = () => $('aim-gun-shells').children;

// ---- (1) every shell of the shown hit's shooter is offered by the icons - no emulation runs here ------------------------
$('shell-choice').value = 'saved:0';
page.paint(); page.select();
ok(icons().length === 3 && !$('aim-gun-shells').hidden, 'three icons: all the shooter\'s shells, the emulation not running', icons().length);
ok(icons().map((b) => b.dataset.shell).join() === 'saved:0,saved:1,saved:2', 'each icon is a value of the one choice (#shell-choice)');
const badge = (b) => (b.children.filter((c) => c.className === 'aim-shell-mark')[0] || {textContent: ''}).textContent;
ok(badge(icons()[0]) === '●' && badge(icons()[1]) === '' && badge(icons()[2]) === '', 'the hit\'s shell wears the chips\' ● as a badge', icons().map(badge));
ok(/Type from the hit\./.test(icons()[0].title) && /UBR-365K/.test(icons()[0].title), 'the chip\'s words are in the icon\'s tooltip');
ok(JSON.stringify(line()) === JSON.stringify({name: 'UBR-365K', kind: 'AP▾', pen: '144', cal: '85', alpha: '160'}), 'the hit\'s shell on the line', line());

// ---- (2) the preview's case: the second icon -> UBR-365P, penetration 194 ------------------------------------------------
icons()[1].onclick();
ok(JSON.stringify(line()) === JSON.stringify({name: 'UBR-365P', kind: 'APCR▾', pen: '194', cal: '85', alpha: '160'}), 'second icon: UBR-365P, 194 mm, the kind sign APCR', line());
ok(icons().map((b) => b.getAttribute('aria-pressed')).join() === 'false,true,false', 'only the picked icon pressed');

// ---- (3) a kind picked by hand: "Manual <kind>" with the figures as they stand, the column closed ----------------------
$('shell-types').children[2].onclick();   // HEAT
ok($('shell-choice').value === 'HOLLOW_CHARGE' && $('shell-kind-menu').open === false, 'the pick is the choice; the column closes');
ok(JSON.stringify(line()) === JSON.stringify({name: 'Manual HEAT', kind: 'HEAT▾', pen: '194', cal: '85', alpha: '160'}), 'Manual HEAT, the figures kept', line());
ok(icons().every((b) => b.getAttribute('aria-pressed') === 'false'), 'no icon pressed for a manual shell');
ok($('shell-types').children.map((b) => b.getAttribute('aria-pressed')).join() === 'false,false,true,false', 'the column marks the picked kind');

// ---- (4) an icon picked afterwards brings the real shell back -----------------------------------------------------------
icons()[2].onclick();
ok(JSON.stringify(line()) === JSON.stringify({name: 'O-365K', kind: 'HE▾', pen: '43', cal: '85', alpha: '280'}), 'third icon: O-365K, its own figures and kind', line());

// ---- (5) a picked gun's shells (⇆) are among the icons, as they were among the chips -----------------------------------
SHELLS.push({kind: 'ARMOR_PIERCING', name: 'BR-412D', penetration100: 175, caliber: 100, alpha: 250, emuGun: 'D-10T', emuGunName: '100 mm D-10T'});
page.paint();
ok(icons().length === 4 && badge(icons()[3]) === '⇆', 'a picked gun\'s shell is offered too, with ⇆', icons().map(badge));
ok(!/\(c\.emuGun \|\| ''\) !== emuShellGun/.test(takeFunction(APP, 'paintGunShells')), 'no filter by the emulated gun left in the icons');

console.log('test_shell_block: ' + passed + ' passed (the preview\'s T-34-85 sample: second icon UBR-365P 194 mm, Manual HEAT, back to O-365K)');
