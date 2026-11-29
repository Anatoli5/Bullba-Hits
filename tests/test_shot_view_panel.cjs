// Three wishes of the user on the Replays shot view's panel (28.11, NOTEBOOK R23; his reason: the panel is overloaded
// and "scary to touch" - the controls get lost because the information starts right under them), on the REAL code:
// (b) the panel is two backings: the control part (what is pressed) first, the information part (what is read) under
//     it, each the panels' --panel, no border; Unpin, the one control that stood among the figures, in the control part;
// (c) the shell switch is Bullba Hits' shell tiles with the shell type's icon - one owner, web/hit-rows.js shellTile,
//     which Hits' gun panel uses too; the styles in web/rows.css, which both pages load;
// (a) the virtual aim circle at the cursor (Hits' emulated live ring, cyan) is out of the shot view behind ONE switch,
//     CURSOR_RING: not built, its option not put into the bar; its code and stored setting kept.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const SV_SRC = read('playback/shot-view.js'), SV_CSS = read('playback/shot-view.css'), ROWS_CSS = read('rows.css'), STYLE = read('style.css');
const APP = read('app.js'), PAGE = read('playback.html'), PB = read('playback/playback.js');
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }
// one CSS rule's declarations by its exact selector: {prop: value}
function rule(css, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(?:^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}').exec(css);
  if (!m) return null;
  const out = {};
  m[1].split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
  return out;
}
// a stub DOM element: enough for hit-rows.js and the shot view's builders
function el(tag) {
  return {tagName: String(tag).toUpperCase(), children: [], parentNode: null, className: '', textContent: '', title: '', attrs: {}, dataset: {}, style: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    replaceChildren() { this.children = []; },
    remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }};
}
const make = (tag, text, cls) => { const e = el(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const box = {document: {createElement: el}};
box.window = box;
vm.runInNewContext(read('hit-rows.js'), box);
vm.runInNewContext(read('shot-shell.js'), box);
const R = box.BullbaRows, SS = box.BullbaShotShell;

// ---- (b) the two parts --------------------------------------------------------------------------------------------
const svBox = {window: {}};
vm.runInNewContext(SV_SRC, svBox);
const panelParts = new Function(takeFunction(SV_SRC, 'panelParts') + '\nreturn panelParts;')();
ok('the bar holds two backings: the control part first, the information part second, each with what it is handed', () => {
  const top = make('div', undefined, 'sv-top'), figs = make('div', undefined, 'sv-figs');
  const p = panelParts(make, [top], [figs]);
  assert.strictEqual(p.bar.className, 'panel sv-bar');
  assert.deepStrictEqual(p.bar.children.map((c) => c.className), ['sv-part sv-controls', 'sv-part sv-info']);
  assert.ok(p.controls.children[0] === top && p.info.children[0] === figs);
});
ok('the shot view builds its bar by panelParts: the top line (its controls) in the control part, the figures in the information part', () => {
  assert.ok(/bar = panelParts\(node, \[top\], \[figs\]\)\.bar;/.test(SV_SRC));
  for (const c of ['shells', 'unpin', 'back', 'again', 'leave']) assert.ok(new RegExp('top\\.appendChild\\(' + c + '\\)').test(SV_SRC), c + ' in the top line');
  assert.ok(!/cellB\.head\.appendChild\(unpin\)/.test(SV_SRC), 'Unpin no longer among the figures');
  assert.ok(!/(figs|cellA\.\w+|cellB\.\w+|c\.\w+)\.appendChild\((again|leave|back|shells|unpin)\)/.test(SV_SRC), 'no control in the information part');
});
ok('each backing wears the panels\' --panel with no border; the bar itself is no backing, a gap between the two', () => {
  const part = rule(SV_CSS, '.sv-part'), bar = rule(SV_CSS, '.sv-bar');
  assert.strictEqual(part.background, 'var(--panel)');
  assert.strictEqual(part.border, '0');
  assert.ok(bar.background === 'none' && bar.border === '0' && bar.padding === '0', 'the bar transparent', bar);
  assert.ok(parseFloat(bar.gap) > 0 && bar['flex-direction'] === 'column', 'a gap between the parts', bar);
  assert.ok(bar.left === '12px' && bar.bottom === '52px' && bar.width === 'min(880px, calc(100% - 340px))', 'its place and width kept');
  assert.ok(/--panel:rgba\(20,24,28,var\(--panel-s\)\)/.test(PAGE), 'the page\'s --panel at the one strength --panel-s');
});

// ---- (c) the shell tiles ------------------------------------------------------------------------------------------
const img = (t) => t.children[0].children[0];
ok('hit-rows.js shellTile: a tile button with its type\'s icon from the folder given; modern HE its own icon; pressed by aria-pressed', () => {
  let clicked = 0;
  const t = R.shellTile({kind: 'HOLLOW_CHARGE'}, {pressed: true, title: 'T', label: 'HEAT', dir: 'icons/', onclick: () => clicked++});
  assert.ok(t.tagName === 'BUTTON' && t.className === 'aim-shell' && t.type === 'button');
  assert.strictEqual(t.attrs['aria-pressed'], 'true');
  assert.strictEqual(t.children[0].className, 'aim-icon');
  assert.strictEqual(img(t).src, 'icons/HOLLOW_CHARGE.png');
  t.onclick(); assert.strictEqual(clicked, 1);
  assert.strictEqual(img(R.shellTile({kind: 'HIGH_EXPLOSIVE', mechanics: 'MODERN'}, {})).src, 'web/icons/HIGH_EXPLOSIVE_MODERN.png', 'the Viewer\'s folder by default');
  assert.strictEqual(R.shellTile({kind: 'ARMOR_PIERCING'}, {}).attrs['aria-pressed'], 'false');
  const g = R.shellTile({kind: 'ARMOR_PIERCING_CR', gunInstallation: 1}, {});
  assert.ok(g.children[1] && g.children[1].className === 'aim-shell-mark' && g.children[1].textContent === '✦', 'the ability-gun mark');
  for (const k of ['ARMOR_PIERCING', 'ARMOR_PIERCING_CR', 'HOLLOW_CHARGE', 'HIGH_EXPLOSIVE', 'HIGH_EXPLOSIVE_MODERN'])
    assert.ok(fs.existsSync(path.join(WEB, 'icons', k + '.png')), k + '.png ships');
  // no text asked (Bullba Hits' gun panel): the icon alone, as before
  assert.deepStrictEqual(t.children.map((c) => c.className), ['aim-icon']);
});
ok('shellTile with a text: the icon, then the text beside it (as the vehicle tile\'s flag with its name); the text carries the ✦ itself', () => {
  const t = R.shellTile({kind: 'ARMOR_PIERCING_CR', gunInstallation: 1}, {text: '◌ APCR 240 ✦', label: 'APCR'});
  assert.deepStrictEqual(t.children.map((c) => c.className), ['aim-icon', 'aim-shell-text']);
  assert.strictEqual(t.children[1].textContent, '◌ APCR 240 ✦');
  assert.ok(/\bwith-text\b/.test(t.className), 'a tile with a text is marked for its width');
  const css = rule(ROWS_CSS, '.aim-shell.with-text'), sv = rule(SV_CSS, '.sv-shells .aim-shell.with-text');
  assert.ok(css && css.width === 'auto', 'rows.css: a tile with text is as wide as it needs', css);
  assert.ok(sv && sv.width === 'auto', 'shot-view.css: the same in the top line', sv);
  assert.ok(rule(ROWS_CSS, '.aim-shell-text'), 'rows.css .aim-shell-text');
  // Bullba Hits' gun panel asks for no text: its tiles keep their look
  assert.ok(!/text:/.test(takeFunction(APP, 'paintGunShells')), 'Hits\' gun panel passes no text');
});

// ---- (B, 29.11) the warning marks stand beside what they warn about --------------------------------------------------
ok('the top line: the title and its two marks (reconstructed, shooter\'s place) in one group, then the shells and the shell estimate\'s mark', () => {
  assert.ok(/head\.appendChild\(title\); head\.appendChild\(reconWarn\); head\.appendChild\(stubWarn\);/.test(SV_SRC), 'the title\'s marks in the title\'s group');
  assert.ok(/top\.appendChild\(head\); top\.appendChild\(shells\); top\.appendChild\(shellWarn\);/.test(SV_SRC), 'the shell estimate after the shells');
  assert.ok(!/top\.appendChild\(reconWarn\)|top\.appendChild\(stubWarn\)/.test(SV_SRC));
  const head = rule(SV_CSS, '.sv-head'), title = rule(SV_CSS, '.sv-title');
  assert.ok(head && head.display === 'flex' && /^1 1 /.test(head.flex) && head['min-width'] === '0', 'the group takes the free room', head);
  assert.ok(title && /^0 1 /.test(title.flex), 'the title does not grow: its marks stand right after its text', title);
  // a hidden mark of the title takes no place (else a shown second mark stands off the title); the group's room is fixed,
  // so nothing else on the line moves when one shows
  assert.ok(/reconWarn\.hidden = !/.test(takeFunction(SV_SRC, 'reconShow')) && /stubWarn\.hidden = !stub/.test(takeFunction(SV_SRC, 'syncTop')));
});
ok('the shot view\'s switch draws each shell of the gun as that tile, the shot\'s own pressed, its tooltip in the page\'s form', () => {
  const shells = make('span'), warn = make('span'), picked = [];
  const S = {mode: 'hits', shellI: 0, data: null,
    rec: {shell: {}, choice: null, context: {index: 0, gunNotes: [], choices: [
      {kind: 'ARMOR_PIERCING', name: 'AP-1', caliber: 100, penetration100: 175.4},
      {kind: 'HIGH_EXPLOSIVE', mechanics: 'MODERN', name: 'HE-1', caliber: 100, penetration100: 50}]}}};
  const f = new Function('root', 'o', 'S', 'shells', 'shellWarn', 'shown', 'pickShell',
    takeFunction(SV_SRC, 'shellTileTitle') + '\n' + takeFunction(SV_SRC, 'paintShells') + '\nreturn paintShells;');
  f({BullbaRows: R, BullbaShotShell: SS}, {}, S, shells, warn, () => {}, (i) => picked.push(i))();
  assert.strictEqual(shells.children.length, 2);
  assert.deepStrictEqual(shells.children.map((t) => t.className), ['aim-shell with-text', 'aim-shell with-text']);
  assert.deepStrictEqual(shells.children.map((t) => img(t).src), ['icons/ARMOR_PIERCING.png', 'icons/HIGH_EXPLOSIVE_MODERN.png']);
  assert.deepStrictEqual(shells.children.map((t) => t.attrs['aria-pressed']), ['true', 'false']);
  const tip = shells.children[0].title.split('\n');
  assert.strictEqual(tip[0], 'AP-1, 100 mm', 'the title: the shell');
  assert.ok(!/^•/.test(tip[1]) && tip.slice(2).every((l) => /^• /.test(l)), 'one sentence, then "•" points: ' + JSON.stringify(tip));
  assert.ok(tip.indexOf('• Click: the heat map and the figures with this shell') > 0, 'what a click does');
  // 29.11 (the user on 1.40: he asked to ADD the type's icon to the shell's name, not to replace the name): the tile is
  // the icon and the chip's text - its fired / assumed / second-mode marks, the type and the penetration
  assert.deepStrictEqual(shells.children.map((t) => t.children.map((c) => c.className)), [['aim-icon', 'aim-shell-text'], ['aim-icon', 'aim-shell-text']]);
  assert.deepStrictEqual(shells.children.map((t) => t.children[1].textContent), ['● AP 175', 'HE 50']);
  shells.children[1].onclick(); assert.deepStrictEqual(picked, [1]);
  assert.ok(!/BullbaShotShell\.chip\(/.test(SV_SRC), 'no text chip in the shot view any more');
});
ok('one owner: Hits\' gun panel builds its tiles and icons through the same hit-rows.js functions; their styles in rows.css, which both pages load', () => {
  assert.ok(/Rows\.shellTile\(c, \{/.test(takeFunction(APP, 'paintGunShells')) && !/node\('button', undefined, 'aim-shell'\)/.test(APP));
  assert.ok(/return Rows\.icon\(name, label, badge\);/.test(takeFunction(APP, 'aimIcon')));
  assert.ok(/return Rows\.shellIconName\(c\);/.test(takeFunction(APP, 'shellIconName')));
  for (const s of ['.aim-shell', '.aim-shell[aria-pressed=true]', '.aim-icon', '.aim-icon img', '.aim-shell-mark']) {
    assert.ok(rule(ROWS_CSS, s), s + ' in rows.css');
    assert.ok(!rule(STYLE, s), s + ' no longer in style.css');
  }
  assert.ok(/href="rows\.css"/.test(PAGE) && /href="web\/rows\.css"/.test(read('index.html')));
  assert.ok(PAGE.indexOf('src="hit-rows.js"') >= 0 && PAGE.indexOf('src="hit-rows.js"') < PAGE.indexOf('src="playback/shot-view.js"'));
  const pressed = rule(SV_CSS, '.sv-shells .aim-shell[aria-pressed=true]');
  // 29.11 after 1.42 (the user: one look for every clickable thing): the one gold frame over the one gold fill (rows.css)
  // 29.11 after 1.43: the gold frame through rows.css's four states (--ctl-frame-press = var(--gold))
  assert.ok(pressed && pressed['border-color'] === 'var(--ctl-frame-press)' && pressed.background === 'var(--ctl-press)', 'pressed in the one gold of every clickable thing');
});

// ---- (a) the virtual circle -----------------------------------------------------------------------------------------
ok('the virtual circle is behind one switch, off: CURSOR_RING false, aimOn() false whatever the stored option, the option not put into the bar', () => {
  assert.strictEqual((SV_SRC.match(/var CURSOR_RING = (\w+);/) || [])[1], 'false');
  assert.strictEqual((SV_SRC.match(/CURSOR_RING/g) || []).length - (SV_SRC.match(/\/\/[^\n]*CURSOR_RING/g) || []).length - (SV_SRC.match(/CURSOR_RING false/g) || []).length, 3,
    'its definition and two uses: the bar\'s option and aimOn');
  const aimOn = (on) => new Function('CURSOR_RING', 'o', takeFunction(SV_SRC, 'aimOn') + '\nreturn aimOn();')(on, {aimToggle: {checked: true}});
  assert.strictEqual(aimOn(false), false, 'not built while off');
  assert.strictEqual(aimOn(true), true, 'the switch brings it back');
  assert.ok(/return !!\(aimOn\(\) && /.test(takeFunction(SV_SRC, 'altOk')), 'altOk (the only start of the ring, alt()) needs aimOn');
  assert.ok(/var aimLabel = CURSOR_RING && o\.aimToggle \?/.test(SV_SRC));
  assert.ok(/<label id="sv-aim" class="sv-aim"[^>]* hidden>/.test(PAGE), 'the option stays hidden where the page has it');
  assert.ok(/#sv-aim-circle'\)\)/.test(PB), 'its stored setting kept');
  assert.ok(/var AIM_COLOUR = '#ff5ad6'/.test(SV_SRC) && /function serverRing\(/.test(SV_SRC), 'the recorded circles untouched');
});
process.stdout.write('test_shot_view_panel: ' + passed + ' passed\n');
