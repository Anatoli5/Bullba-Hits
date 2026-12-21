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
ok(/if \(!MAPV && autoStart\(params\)/.test(block) && /if \(!MAPV\) report\(/.test(block), 'no autoplay and no battle opening record');
ok(/if \(MAPV\) return BullbaMapList\.address\(MAPV\)/.test(src), 'the full-screen state carries the map, not a battle');
const css = fs.readFileSync(path.join(__dirname, '..', 'web', 'viewer.css'), 'utf8');
ok(['#bar', '#list-own', '#list-enemy', '#keep-replay', '#countdown'].every(id => css.indexOf('body.map-only ' + id) >= 0), 'the time bar, team lists, keep star and countdown hidden for a map');
const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
ok(html.indexOf('playback/arenas.js') > 0 && html.indexOf('playback/map-list.js') > 0 && html.indexOf('playback/map-list.js') < html.indexOf('playback/playback.js'), 'the page loads the table and the list before playback.js');
const exp = fs.readFileSync(path.join(__dirname, '..', 'mod', 'local_armor_inspector', 'exporter.py'), 'utf8');
ok(exp.indexOf("'web/playback/arenas.js'") > 0 && exp.indexOf("'web/playback/map-list.js'") > 0, 'both files shipped (ASSETS)');

console.log('ok - maps list: ' + checks + ' checks');
