// The Maps list of Bullba Replays (21.12.2026, the user: "open a map, not a replay, from the list of maps, in all its
// variations for the modes"). web/playback/map-list.js over the client's arena data (web/playback/arenas.js, made by
// tools/build_arena_list.py) and over a small fixture in the same shape: the rows (one a map, its modes as choices; a
// night copy its own row; event maps after the others; one title twice in a group told apart), the variant opened, the
// address round trip, the stand-in battle the map request is made for; and in playback.js (by its source text) that an
// opened map asks for its map alone - no battle file, no replay, no vehicles - and keeps the battle's parts off.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const L = require('../web/playback/map-list.js');
const REAL = require('../web/playback/arenas.js');
let checks = 0;
function ok(cond, what, detail) { assert.ok(cond, what + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); checks++; }

// a fixture in the generated shape (the client's names and boxes of NA 2.4.2.2)
const CAT = { client: 'v.2.4.2.2 #1020', gameplays: { ctf: 'Standard Battle', domination: 'Encounter Battle', comp7: 'Onslaught', assault2: 'Attack/Defense' },
  arenas: [
    { name: '05_prohorovka', id: 4, title: 'Prokhorovka', box: [-500, -500, 500, 500], season: 'summer',
      modes: [{ gameplay: 'ctf' }, { gameplay: 'domination' }, { gameplay: 'assault2' }, { gameplay: 'comp7', box: [-500, -400, 300, 400] }] },
    { name: '28_desert_comp7_nb', id: 2018, title: 'Sand River: Night', box: [-500, -500, 500, 500], season: 'desert', modes: [{ gameplay: 'comp7' }] },
    { name: '120_graf_zeppelin_scc', id: 809, title: 'Nordskar', event: true, box: [-400, -400, 400, 400], modes: [{ gameplay: 'ctf' }] },
    { name: '120_graf_zeppelin_x', id: 9999, title: 'Nordskar', event: true, box: [-400, -400, 400, 400], modes: [{ gameplay: 'ctf' }] },
    { name: '120_graf_zeppelin', id: 810, title: 'Nordskar', box: [-400, -400, 400, 400], modes: [{ gameplay: 'ctf' }] },
    { name: '28_desert', id: 13, title: 'Sand River', box: [-500, -500, 500, 500], modes: [{ gameplay: 'ctf' }, { gameplay: 'comp7' }] }
  ] };

let rows = L.rows(CAT);
ok(rows.map(r => r.name).join() === '120_graf_zeppelin,05_prohorovka,28_desert,28_desert_comp7_nb,120_graf_zeppelin_scc,120_graf_zeppelin_x',
  'ordinary maps by title first, then the event maps', rows.map(r => r.name));
const pro = rows.find(r => r.name === '05_prohorovka');
ok(pro.modes.length === 4 && pro.modes.map(m => m.name).join() === 'Standard Battle,Encounter Battle,Attack/Defense,Onslaught', 'one row, its modes by the client\'s names', pro.modes);
ok(pro.modes[3].box && pro.modes[3].box[1] === -400 && !pro.modes[0].box, 'Onslaught\'s own play area kept on its mode only', pro.modes);
ok(rows.find(r => r.name === '28_desert_comp7_nb').title === 'Sand River: Night', 'a night copy (another space) is its own row');
ok(rows.find(r => r.name === '120_graf_zeppelin').sub === '' && rows.find(r => r.name === '120_graf_zeppelin_scc').sub === '120_graf_zeppelin_scc',
  'one title twice in a group: told apart by the arena; alone in its group: no sub', rows.filter(r => r.title === 'Nordskar'));

// the variant opened and the address
let v = L.variant(CAT, '05_prohorovka', 'comp7');
ok(v.arena === '05_prohorovka' && v.gameplay === 'comp7' && v.title === 'Prokhorovka' && v.modeName === 'Onslaught' && v.box[2] === 300, 'the variant opened', v);
ok(L.variant(CAT, '05_prohorovka', 'nope').gameplay === 'ctf', 'an unknown mode of a known map: its first mode');
ok(L.variant(CAT, 'xx_nowhere', 'ctf') === null, 'an unknown map: none');
const words = L.address(v);
ok(words === 'map=05_prohorovka&mode=comp7', 'the address words', words);
const params = {}; ('host=game&' + words + '&cam=1,2,3,0.1,0.2,50').split('&').forEach(kv => { const p = kv.split('='); params[p[0]] = decodeURIComponent(p[1] || ''); });
const back = L.parse(params, CAT);
ok(back && back.arena === v.arena && back.gameplay === v.gameplay, 'the address round trip (a reload opens the same map and mode)', back);
ok(L.parse({ map: '05_prohorovka' }, CAT).gameplay === 'ctf', 'a map with no mode: its first');
ok(L.parse({ map: '../x' }, CAT) === null && L.parse({ map: '05_prohorovka', mode: 'a&b' }, CAT) === null && L.parse({}, CAT) === null, 'nothing else opens a map');

// the stand-in battle the map request is made for: the arena and gameplay, nothing of a battle
const b = L.battle(v);
ok(b.meta.map === '05_prohorovka' && b.meta.gameplay === 'comp7' && b.meta.mapTitle === 'Prokhorovka', 'the map request takes the arena and the mode', b.meta);
ok(b.vehicles.length === 0 && b.shots.length === 0 && b.meta.end === 0 && b.meta.periods.length === 0, 'no vehicles, shots or time', b);

// the client's own table (generated): what the variations turned out to be
rows = L.rows(REAL);
ok(REAL.client && rows.length >= 50, 'the generated table lists the client\'s maps', { client: REAL.client, maps: rows.length });
ok(rows.some(r => r.name === '05_prohorovka' && r.title === 'Prokhorovka' && r.modes.some(m => m.gameplay === 'comp7' && m.box)), 'Prokhorovka\'s Onslaught with its own play area');
ok(rows.some(r => r.name === '28_desert_comp7_nb' && /Night/.test(r.title)), 'Sand River: Night its own map');
ok(!rows.some(r => r.name === '01_karelia' && r.modes.some(m => m.gameplay === 'assault')), 'Karelia\'s assault, which its space gives no visibility bit, left out');
ok(rows.every(r => /^[0-9a-z_]+$/.test(r.name) && r.modes.length && r.modes.every(m => m.name)), 'every row openable by the map request and every mode named');
ok(!rows.some(r => /^hangar|^h\d+_/.test(r.name)), 'no hangar');

// playback.js (source): an opened map asks for its map alone and keeps the battle's parts off
const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
const start = src.indexOf('  Promise.resolve().then(function () {\n    BID = params.battle');
ok(start > 0, 'the start block found');
const block = src.slice(start, src.indexOf('}).catch(', start));
ok(/MAPV = BullbaMapList\.parse\(params, ARENAS\)/.test(block), 'the address opens a map with no battle');
const mapAt = block.indexOf('if (MAPV) { MAP ='), fileAt = block.indexOf('battleFile(BID');
ok(mapAt > 0 && mapAt < fileAt && /return \{ mapOnly: true \}/.test(block), 'an opened map returns before the battle file is asked for');
ok(/if \(info\.mapOnly\) return \{ battle: BullbaMapList\.battle\(MAPV\) \}/.test(block), 'no replay built: the stand-in battle');
ok(/\(MAPV \? Promise\.resolve\(\{\}\) : vehiclesFor\(b, raw\)\)/.test(block), 'no vehicle files read');
ok(/jsMap\(b\)/.test(block) && /function jsMap\(b\) \{\s*var arena = b\.meta\.map, gameplay = b\.meta\.gameplay;/.test(src), 'the map through the one path (jsMap -> MapBuildPage.obtain -> the mod\'s mapRaw or the game folder)');
ok(/if \(!MAPV && autoStart\(params\)/.test(block) && /\n\s+report\(window\.__ready\)/.test(block), 'no autoplay; its opening is recorded as a battle\'s is (21.12)');
ok(/if \(MAPV\) return BullbaMapList\.address\(MAPV\)/.test(src), 'the full-screen state carries the map, not a battle');
const css = fs.readFileSync(path.join(__dirname, '..', 'web', 'viewer.css'), 'utf8');
ok(['#bar', '#list-own', '#list-enemy', '#keep-replay', '#countdown'].every(id => css.indexOf('body.map-only ' + id) >= 0), 'the time bar, team lists, keep star and countdown hidden for a map');
const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
ok(html.indexOf('playback/arenas.js') > 0 && html.indexOf('playback/map-list.js') > 0 && html.indexOf('playback/map-list.js') < html.indexOf('playback/playback.js'), 'the page loads the table and the list before playback.js');
const exp = fs.readFileSync(path.join(__dirname, '..', 'mod', 'local_armor_inspector', 'exporter.py'), 'utf8');
ok(exp.indexOf("'web/playback/arenas.js'") > 0 && exp.indexOf("'web/playback/map-list.js'") > 0, 'both files shipped (ASSETS)');

// His case (21.12 after 1.66): 'Westwall' - a copy of Siegfried Line - was labelled 'Standard Battle' and read as an
// ordinary map. The client ties it to its Stories mode (the plan NewOnboarding_Mission1_* of story_mode.pkg).
rows = L.rows(REAL);
const ww = rows.filter(r => r.title === 'Westwall')[0];
ok(ww && ww.group === 'special' && ww.modes.length === 1 && ww.modes[0].name === 'Stories' && /not a random battle/i.test(ww.kind), 'Westwall: a special map of Stories', ww);
ok(L.variant(REAL, '14_siegfried_line_nom', 'ctf').modeName === 'Stories', 'the heading uses the same name');
const sl = rows.filter(r => r.name === '14_siegfried_line')[0];
ok(sl.group === 'random' && sl.modes[0].name === 'Standard Battle' && sl.kind === 'Random battles and Onslaught', 'the ordinary Siegfried Line stays a random battle map', sl);
const special = rows.filter(r => r.group === 'special');
ok(special.length === 13 && special.every(r => r.special !== 'Standard Battle' && r.special !== 'Special map'), 'the 13 special maps each named by the mode the client ties them to', special.map(r => r.name + ' ' + r.special));
ok(rows.map(r => r.group).join().replace(/(\w+)(,\1)+/g, '$1') === 'random,onslaught,special', 'random battle maps, Onslaught only, special modes - each group once');
ok(rows.filter(r => r.group === 'onslaught').every(r => r.modes.length === 1 && r.modes[0].gameplay === 'comp7'), 'the night copies: Onslaught only');
ok(L.rows(CAT).filter(r => r.group === 'special').every(r => r.special === 'Special map' && r.modes[0].name === 'Special map'), 'no tie in the client: Special map, nothing invented');

// the mode selected on a tile, and the prepared mark
const P2 = L.rows(CAT).filter(r => r.name === '05_prohorovka')[0];
ok(L.selected(P2, null, null) === 'ctf' && L.selected(P2, null, 'comp7') === 'comp7' && L.selected(P2, 'domination', 'comp7') === 'domination' && L.selected(P2, null, 'gone') === 'ctf', 'selected: the open mode, else the last opened, else the first');
const RD = { '05_prohorovka': { comp7: true } };
ok(L.readiness(P2, 'comp7', RD).state === 'ready' && L.readiness(P2, 'ctf', RD).state === 'part' && /Onslaught/.test(L.readiness(P2, 'ctf', RD).words), 'prepared for the selected mode, or for another one');
ok(L.readiness(P2, 'ctf', {}).state === 'none' && L.readiness(P2, 'ctf', null).text === '', 'not prepared; nothing said while not known');

// the tiles drawn: a stub DOM
class El {
  constructor(tag, text, cls) { this.tag = tag; this.text = text || ''; this.className = cls || ''; this.kids = []; this.attrs = {}; this.hidden = false; this.title = ''; }
  appendChild(c) { this.kids.push(c); return c; } setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k]; }
  set textContent(v) { this.text = String(v); } get textContent() { return this.text + this.kids.map(k => k.textContent).join(''); }
  all(f) { return this.kids.reduce((a, k) => a.concat(f(k) ? [k] : [], k.all(f)), []); }
}
global.BullbaRows = { node: (tag, text, cls) => new El(tag, text, cls) };
const mem = {}, store = { getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = v; } };
function drawn(o) { const box = new El('div'), opened = []; const paint = L.draw(box, Object.assign({ cat: CAT, rich: true, open: null, ready: null, store, choose: (a, g) => opened.push(a + ' ' + g) }, o)); return { box, opened, paint, row: n => box.kids.filter(k => k.attrs['data-map'] === n)[0] }; }
const EV = { stopPropagation() { this.stopped = true; } };
const buttons = r => r.all(k => k.className === 'map-mode'), pressed = r => buttons(r).filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.text).join();
let d = drawn(), tile = d.row('05_prohorovka');
ok(pressed(tile) === 'Standard Battle' && /in the selected mode, Standard Battle/.test(tile.title), 'one mode selected on the tile, the first', tile.title);
tile.onclick(EV); ok(d.opened.join() === '05_prohorovka ctf', 'a click on the tile opens the selected mode', d.opened);
buttons(tile)[3].onclick(EV); ok(d.opened[1] === '05_prohorovka comp7', 'a click on another mode opens it at once', d.opened);
d = drawn(); tile = d.row('05_prohorovka');
ok(pressed(tile) === 'Onslaught', 'the mode opened last is the selected one'); tile.onclick(EV); ok(d.opened.join() === '05_prohorovka comp7', 'and the tile opens it');
ok(pressed(drawn({ open: { arena: '05_prohorovka', gameplay: 'domination' } }).row('05_prohorovka')) === 'Encounter Battle', 'the open map: its open mode');
const night = d.row('28_desert_comp7_nb');
ok(!buttons(night).length && night.all(k => k.className === 'map-mode-one' && k.tag === 'span' && k.text === 'Onslaught').length === 1, 'one mode: a plain label, no button');
const mark = r => r.all(k => k.className === 'map-ready')[0];
ok(mark(tile).attrs['data-state'] === 'unknown' && mark(tile).title === '' && (d.paint(RD), mark(tile).attrs['data-state'] === 'ready' && mark(night).attrs['data-state'] === 'none' && /opens at once/.test(tile.title) && /about a minute/.test(night.title)), 'the marks come in place once known');
// the user on 1.67 (21.12): the mark was the words 'Not prepared' on every tile - it is an icon, its words are in its own tooltip
ok(mark(tile).text === '' && mark(night).text === '' && /^Prepared\n\S/.test(mark(tile).title) && /^Not prepared\n\S/.test(mark(night).title) && mark(tile).attrs['data-tip-own'] === '' && mark(night).attrs['aria-label'] === 'Not prepared', 'the mark is an icon: no words on the tile, its name and one sentence in its own tooltip');
ok(/\.map-ready\{[^}]*border-radius:50%/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'viewer.css'), 'utf8')), 'and the icon is drawn by the style sheet');
const hide = d.box.all(k => k.tag === 'button' && k.text === 'Hide')[0], sp = d.row('120_graf_zeppelin_scc');
ok(hide && !sp.hidden && (hide.onclick(EV), sp.hidden && hide.text === 'Show' && !tile.hidden), 'the special maps hidden by their heading\'s button');
ok(drawn().row('120_graf_zeppelin_scc').hidden, 'and it is remembered');

// the base screen has one list (the user on 1.66: the menu dropped a second one over it)
const cut = (name) => { const a = src.indexOf('  function ' + name); return src.slice(a, src.indexOf('\n  }\n', a)); };
const menuFn = cut('renderReplayMenu'), homeFn = cut('noBattle');
ok(/var home=!BID&&!MAPV;topLine\.battle\.button\.disabled=home;if\(home\)\{[^}]*replayMenu\(false\);return;\}/.test(menuFn) && menuFn.indexOf('return;}') < menuFn.indexOf('sourceBar()'), 'nothing open: the heading drops no list, for replays and maps alike');
ok(/if \(on && tbtn\.disabled\) on = false/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'topline.js'), 'utf8')), 'a disabled heading opens no menu');
ok(/replaceChildren\(sourceBar\(\)\)/.test(homeFn) && homeFn.indexOf('sourceBar()') < homeFn.indexOf('if (MAPS_SHOWN)') && /id="replay-home-source"/.test(html), 'the source line stands on the base screen, whatever is listed and also with no replays');
ok(/MapBuildPage\.prepared\(Object\.assign\(mapSource\(/.test(src) && /MapBuildPage\.obtain\(Object\.assign\(mapSource\(client\)/.test(src), 'the prepared mark asks the map builder with the same source an opening uses');
// The user on 1.67 in the game (21.12): no map was marked prepared though he had watched replays on them. In the game the
// installed client came from the replay list, whose client is the WHOLE text of version.xml, while a built map's record
// names the client as a battle's record does ('v.2.4.2.2 #1020', his data): compared as text they never matched - the
// mark said 'not prepared', and a map opened from the list asked the mod for its files before the built one was found.
{
  const cut = (name) => { const m = new RegExp('^  function ' + name + '\\(.*$', 'm').exec(src); ok(!!m, 'playback.js has ' + name); return m ? m[0] : ''; };
  const XML = '<version.xml>\n\t<appname>\t#menu:login/version\t</appname>\n\t<version> v.2.4.2.2 #1020 </version>\n\t<meta>\n\t\t<client> 2683203 </client>\n\t</meta>\n</version.xml>';
  const make = new Function('GAMEV', 'FILES', cut('clientText') + '\n' + cut('installedClient') + '\nreturn installedClient();');
  ok(make(null, { client: XML }) === 'v.2.4.2.2 #1020', 'in the game: the installed client as a battle\'s record names it', make(null, { client: XML }));
  ok(make({ client: 'v.2.4.2.2 #1020' }, null) === 'v.2.4.2.2 #1020' && make(null, null) === null && make(null, { client: 'v.2.4.2.2 #1020' }) === 'v.2.4.2.2 #1020', 'outside the game as before; nothing known - null; a bare text kept');
  ok(/mapSource\(installedClient\(\)\)/.test(src) && /MAPV && installedClient\(\)/.test(src) && !/mapSource\([^)]*FILES/.test(src), 'the mark and an opening from the list both ask with that text');
}

console.log('ok - maps list: ' + checks + ' checks');

// 21.12 (backlog 221): the list opened while the mod still checks the stored maps after a client update reads the marks
// again by itself until the check is done (the mod's note does not reach the page in the game: docs/map/mod.md)
process.on('exit', () => { if (!marksRead) { console.error('the marks were not read again'); process.exitCode = 1; } });
let marksRead = false;
(async () => {
  const block = /^  var MAPS_READY=null[\s\S]*?^  function chooseMap/m.exec(src)[0].replace(/^  function chooseMap$/m, ''), painted = [];
  let looks = 0, waits = 0;
  const vm = require('vm'), ctx = vm.createContext({ console, listeners: [], ARENAS: { arenas: [] }, BID: null, MAPV: null, outside: () => false, entryMetadata: null, mapSource: () => ({}), installedClient: () => null, localStorage: null,
    BullbaMapList: { draw: () => (r) => painted.push(r) }, setTimeout: (f) => { waits++; setImmediate(f); },
    MapBuildPage: { checking: async () => looks < 2, prepared: async () => ({ look: ++looks }) } });
  vm.runInContext(block + '\n  mapRows();', ctx);
  for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(painted.map((r) => r.look), [1, 2, 3], 'read until the check is done, then no more'); assert.strictEqual(waits, 2);
  marksRead = true;
})().catch((e) => { console.error(e); process.exit(1); });
