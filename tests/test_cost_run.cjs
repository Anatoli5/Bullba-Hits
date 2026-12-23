// The replay player's cost run (23.12.2026, BACKLOG 244): web/playback/cost-run.js - the walk through the phases with a
// stand-in for the page, the clock and the graphics card, the figures, the table and its one sentence; and that the
// page's part of it (playback.js) never touches a control the settings store remembers.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const CR = require('../web/playback/cost-run.js');
let checks = 0;
function ok(cond, what, got) { assert.ok(cond, what + (got === undefined ? '' : ': ' + JSON.stringify(got))); checks++; }
const idx = (id) => CR.PHASES.findIndex((p) => p.id === id), LAST = CR.PHASES.length - 1;

// a page of 60 frames/s: a query answers 3 frames later, a frame is finished 20 ms after its submission; the fourth
// frame without shadows takes 400 ms (more shaders built)
function stand(over) {
  const S = Object.assign({ now: 1000, log: [], sent: [], ways: {}, restored: 0, rewinds: {}, live: { q: 0, s: 0 }, open: 0, nested: false, timers: [] }, over);
  let phase = null;
  const gl = { SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, QUERY_RESULT_AVAILABLE: 4, QUERY_RESULT: 5,
    createQuery: () => { S.live.q++; return {}; }, deleteQuery: () => { S.live.q--; },
    beginQuery: (e, q) => { if (S.open) S.nested = true; S.open++; q.ms = S.part === 'shadows' ? 1 : phase.id === 'half' ? 2 : 4; }, endQuery: () => { S.open--; S.ended = S.now; },
    getQueryParameter: (q, what) => { if (what === 4) { q.asked = (q.asked || 0) + 1; return q.asked >= 3; } return q.ms * 1e6; },
    getParameter: () => !!S.disjoint, fenceSync: () => { S.live.s++; return { at: S.now }; }, deleteSync: () => { S.live.s--; },
    getSyncParameter: (s) => (S.stuck ? 0 : S.now - s.at >= 20 ? 3 : 0) };
  const run = new CR.Run({ gl, ext: { TIME_ELAPSED_EXT: 7, GPU_DISJOINT_EXT: 8 }, clock: () => S.now, later: (fn, ms) => S.timers.push([S.now + Math.max(4, ms), fn]),
    apply: (p) => { phase = p; if (S.breakAt === p.id) throw new Error('no'); }, rewind: () => { S.rewinds[phase.id] = (S.rewinds[phase.id] || 0) + 1; }, restore: () => { S.restored++; },
    facts: () => ({ w: 100, h: 50, tris: 10, calls: 2, vehicles: 3 }), show: () => {}, send: (m) => { S.sent.push(Object.assign({ t: S.now }, m)); }, done: (rows, why) => { S.done = { rows, why }; } });
  S.run = run;
  S.frame = function () {
    const gap = phase.id === 'shadows' && S.ways.shadows && S.ways.shadows.length === 3 ? 400 : 16;
    const end = S.now + gap;
    S.timers.sort((a, b) => a[0] - b[0]);
    while (S.timers.length && S.timers[0][0] <= end) { const x = S.timers.shift(); S.now = Math.max(S.now, x[0]); x[1](); S.timers.sort((a, b) => a[0] - b[0]); }
    S.now = end;
    const at = phase, way = run.frame(S.now, gap), id = phase.id; if (at !== phase) S.ways[id] = [];
    (S.ways[id] = S.ways[id] || []).push(way);
    if (way === 'draw') { S.part = 'shadows'; run.part('shadows'); S.part = 'view'; run.part('view'); run.part(null); }
    else if (way === 'clear') { S.part = 'view'; run.part('view'); run.part(null); }
  };
  return S;
}
{
  const S = stand(); S.run.start();
  for (let i = 0; i < 5000 && !S.done; i++) S.frame();
  const rows = S.done && S.done.rows;
  ok(rows && rows.length === CR.PHASES.length && rows.every((r, i) => r.phase === i), 'every phase gives its row, in order');
  ok(S.restored === 1 && !S.nested && S.open === 0, 'put back once; the two timers of a frame one after the other');
  ok(S.live.q === 0 && S.live.s === 0, 'no query or fence left', S.live);
  const span = (i) => S.sent.filter((m) => m.phase === i && (m.step === 'begin' || m.step === 'end')).map((m) => m.t);
  ok(CR.PHASES.every((p, i) => { const s = span(i); return s.length === 2 && s[1] - s[0] >= CR.MEASURE && s[1] - s[0] < CR.MEASURE + 40; }), 'the mod is told the begin and the end of each phase');
  ok(S.rewinds.shadows === 2 && S.rewinds.vehicles === 1, 'a stall while settling starts the same moment again', S.rewinds);
  const last = S.sent.filter((m) => m.step === 'row');
  ok(last.length === CR.PHASES.length && last.filter((m) => m.last).length === 1 && last[LAST].last, 'the rows to the mod, the last one marked');
  ok(rows[0].gpuShadows === 1 && rows[0].gpuView === 4 && rows[0].gpuFrame === 5 && rows[0].doneP50 >= 20 && rows[0].doneP50 < 30, 'GPU by part, and submit to finish', rows[0]);
  ok(Math.abs(rows[0].pageFps - 62.5) < 0.1 && rows[0].w === 100, 'the page\'s own frames');
  ok(S.ways.plain.every((w) => w === 'clear') && rows[idx('plain')].tris === 0, 'plain colour: the canvas cleared, never the scene');
  ok(S.ways.still.slice(0, 2).every((w) => w === 'draw') && S.ways.still.slice(2).every((w) => w === 'none') && rows[idx('still')].pics === 0, 'nothing changes: the scene drawn twice, then nothing');
  ok(S.ways.dot.slice(2).every((w) => w === 'dot'), 'small change: no drawing');
  ok(Math.abs(rows[idx('second')].pics - 31.25) < 1 && Math.abs(rows[idx('second')].gpuFrame - 2.5) < 0.1, 'every second frame drawn: half the GPU a page frame', rows[idx('second')]);
}
{
  let S = stand(); S.run.start(); for (let i = 0; i < 100; i++) S.frame();
  S.run.stop('stopped'); S.run.stop('again');
  ok(S.restored === 1 && S.done.rows === null && S.done.why === 'stopped' && S.live.q === 0 && S.live.s === 0 && S.open === 0, 'stopped: put back once, nothing left');
  ok(S.sent.filter((m) => m.step === 'stop').length === 1, 'the mod is told once');
  S = stand({ breakAt: 'plants' }); S.run.start();
  let error = null; for (let i = 0; i < 2000 && !error; i++) { try { S.frame(); } catch (e) { error = e; S.run.stop('error: ' + e.message); } }
  ok(error && S.restored === 1 && /^error/.test(S.done.why), 'an error in a phase puts everything back');
  S = stand({ stuck: true }); S.run.start(); for (let i = 0; i < 5000 && !S.done; i++) S.frame();
  ok(S.done && S.done.rows.length === CR.PHASES.length && S.done.rows[0].doneP50 === null, 'a card that never answers does not hold the run');
}
// the table and the sentence, on made-up game figures (ms a game frame)
{
  const S = stand(); S.run.start(); for (let i = 0; i < 5000 && !S.done; i++) S.frame();
  const rows = S.done.rows;
  const games = (o) => { const g = {}; CR.PHASES.forEach((p, i) => { const v = o[p.id] || o.now; g[i] = { fps: 1000 / v, p50: v, p95: v, longest: v }; }); return g; };
  ok(CR.conclusion(rows, games({ now: 30, plain: 27, still: 15 })) === 'Handing the picture to the game costs about 40 % of the game\'s frame time; drawing the scene about 10 %.', 'the hand-over is the cost');
  ok(/costs less than 3 % .*; drawing the scene about 50 %\./.test(CR.conclusion(rows, games({ now: 30, plain: 15, still: 15 }))), 'the drawing is the cost', CR.conclusion(rows, games({ now: 30, plain: 15, still: 15 })));
  ok(/no clear difference/.test(CR.conclusion(rows, games({ now: 30, still: 28, again: 34 }))), 'a difference inside the noise is not told as one');
  ok(/no clear difference/.test(CR.conclusion(rows, games({ now: 16.7, still: 16.6 }))), 'two equal first and last phases do not make a hair a finding');
  const t = CR.table(rows, games({ now: 30, vehicles: 24, plain: 27, still: 15 })), cost = (tb, id) => tb.rows[idx(id)][6];
  ok(t.head[6][0] === 'costs, % of game frame time' && cost(t, 'vehicles') === '20 %' && cost(t, 'now') === '' && cost(t, 'again') === '± 0 %' && t.rows[0][1] === '33.3', 'costs by the game\'s frame time', t.rows[2]);
  const o = CR.table(rows, null);
  ok(o.head[6][0] === 'costs, % of GPU time' && cost(o, 'half') === '40 %' && cost(o, 'still') === '100 %' && o.rows[0][1] === '-' && o.note === '', 'outside the game: costs by the GPU, no game column, no sentence', o.rows[idx('half')]);
}
// the page's part: no control the store remembers is written, and one owner of the GPU timer
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  const part = src.slice(src.indexOf('  var costRun = null'), src.indexOf('  // ------------------------------------------------------------------ ground bench (round 5)'));
  ok(part.length > 1000 && !/setShadows|settingStore|\.checked|\.value\b|dispatchEvent/.test(part), 'the cost run writes no control and no store');
  ok(/function castShadows\(on\) \{[^}]*\}/.test(src) && !/checked/.test(/function castShadows\(on\) \{[^}]*\}/.exec(src)[0]), 'its shadows switch leaves the checkbox alone');
  ok(/if \(costOn && timerExt && !benchBusy && !costRun /.test(src), 'the readout\'s own timer rests while the run is on');
}
// the page's part run whole over stand-ins: 60 frames/s, the game's figures read from the mod's file, everything back
async function glue() {
  const vm = require('vm');
  const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
  const part = src.slice(src.indexOf('  var costRun = null'), src.indexOf('  // ------------------------------------------------------------------ ground bench (round 5)'));
  const el = () => ({ children: [], style: {}, hidden: true, textContent: '', appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, remove() { this.gone = true; } });
  const els = {}, on = {}, body = el(), sent = [], cast = [], ratios = [];
  const words = (e) => (e.textContent || '') + (e.children || []).map(words).join('|');
  const box = { console, Math, Date, Promise, Object, setTimeout, BullbaCostRun: CR, T: { Color: function () {} }, performance: { now: () => box.clock }, clock: 0,
    $: (id) => els[id] || (els[id] = el()), document: { createElement: el, createTextNode: (x) => ({ textContent: x }), body, addEventListener: (n, f) => { on[n] = f; }, hidden: false },
    window: { addEventListener: (n, f) => { on[n] = f; } }, brStack() {}, requestRender() {}, shadowDirty() {}, setFollow(r) { box.follow = r; }, togglePlay() { box.playing = !box.playing; }, fullOn: () => true,
    battle: { meta: { map: '34_redshire' } }, benchBusy: false, sheetOn: null, shotView: { active: () => box.shot }, shot: false, t: 299.5, tEnd: 300, playing: false, speed: 4, follow: null,
    cam: { yaw: 1 }, camGoal: { yaw: 1 }, shadowsOn: true, castShadows(v) { box.shadowsOn = v; cast.push(v); }, vehicles: [{ visible: true }, { visible: false }], timerExt: null,
    layers: { terrain: { visible: true }, visual: { visible: true }, objects: { visible: false }, trees: { visible: true }, bushes: { visible: true }, vehicles: { visible: true } },
    gl: { fenceSync: () => null }, costPicture: 0,
    renderer: { ratio: 2, domElement: { width: 200, height: 100 }, info: { render: { triangles: 5, calls: 1 } }, getPixelRatio() { return this.ratio; }, setPixelRatio(v) { this.ratio = v; ratios.push(v); },
      getClearAlpha: () => 1, getClearColor() {}, setRenderTarget() {}, setClearColor() {}, clear() { box.costPicture++; } },
    host: { canSend: () => true, send: (n, m) => { sent.push(m); return Promise.resolve(); } },
    waitFor: (test, look) => look(), loadData: () => Promise.resolve({ run: sent[0].report.run, games: CR.PHASES.map((p, i) => [i, { fps: 40, p50: p.id === 'still' ? 10 : 25, p95: 30, longest: 50 }]) }) };
  vm.createContext(box); vm.runInContext(part, box);
  const frame = () => { box.clock += 16; if (box.playing) { box.t += 0.016 * box.speed; if (box.t >= box.tEnd) box.ranOut = true; }
    if (!vm.runInContext('!!costRun', box)) return false;
    box.now = box.clock;
    vm.runInContext("var way = costRun.frame(now, 16); if (way !== 'draw') costStand(way); else if (costRun) { costRun.part('shadows'); costRun.part('view'); costRun.part(null); }", box); return true; };
  box.shot = true; els['cost-measure'].onclick();
  ok(!vm.runInContext('costRun', box) && /shot view/.test(words(els['cost-run'])), 'not in the shot view');
  box.shot = false; els['cost-measure'].onclick();
  ok(/Measuring 1 of 11: as set now/.test(words(els['cost-run'])) && els['cost-measure'].textContent === 'Stop', 'it says where it is');
  while (frame());
  await new Promise((r) => setTimeout(r, 20));
  const back = () => box.t === 299.5 && box.speed === 4 && box.playing === false && box.shadowsOn && box.renderer.ratio === 2 && !box.layers.objects.visible && ['terrain', 'visual', 'trees', 'bushes', 'vehicles'].every((k) => box.layers[k].visible);
  ok(back() && !box.ranOut, 'everything as it was; near the end of the battle the moment lies earlier, so it never ran out');
  ok(cast.join() === 'false,true' && ratios.join() === '1,2' && box.costPicture > 100 && body.children.length === 1 && body.children[0].gone, 'shadows, size, plain colour and the small square: each once and taken away', [cast, ratios]);
  const said = words(els['cost-run']);
  ok(/Measured at 200x100/.test(said) && /costs, % of game frame time/.test(said) && /Handing the picture to the game costs about 60 % of the game's frame time; drawing the scene less than 3 %\./.test(said), 'the table and the sentence', said.slice(-200));
  ok(sent.every((m) => m.action === 'playbackReport' && m.report.kind === 'cost' && Object.keys(m.report).length <= 40), 'the mod takes 40 fields of a report at most');
  els['cost-measure'].onclick(); for (let i = 0; i < 130; i++) frame();
  on.change();
  ok(back() && els['cost-run'].hidden && els['cost-measure'].textContent === 'Measure' && sent[sent.length - 1].report.step === 'stop', 'a control used in the middle: stopped, everything as it was');
}
glue().then(() => console.log('ok - cost run: ' + checks + ' checks'), (e) => { console.error(e); process.exit(1); });
