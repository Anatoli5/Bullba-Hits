// The replay viewer draws its scene only when something changed (23.11.2026, the plan of
// outputs/stutter-audit-2026-11-23.md, candidate 6: the scene was drawn on every animation frame, paused and still too).
// web/playback/playback.js needsRender, cut out by name: a paused, still scene with no input is not drawn (but for the
// redraw at most 1 s after the last one); playing, a moved camera, the clock moved, an input or a setting, a shadow map
// redrawn or something alive on the wall clock draws the frame. 23.12.2026: the whole frame over stand-ins.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
function cut(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, 'playback.js has function ' + name);
  let d = 0, i = SRC.indexOf('{', at);
  for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}' && --d === 0) break; }
  return SRC.slice(at, i + 1);
}
const box = {};
vm.runInNewContext(cut('needsRender') + '\nthis.needsRender = needsRender;', box);
const still = { asked: false, playing: false, live: false, camMoved: false, timeMoved: false, shadows: false, idleMs: 16 };
let checks = 0;
function ok(cond, what, got) { assert.ok(cond, what + (got === undefined ? '' : ': ' + JSON.stringify(got))); checks++; }

// a paused, still scene: one minute of frames at 60 fps draws only the once-a-second redraw
let drawn = 0, last = 0;
for (let f = 1; f <= 3600; f++) {
  const now = f * 1000 / 60;
  if (box.needsRender(Object.assign({}, still, { idleMs: now - last }))) { drawn++; last = now; }
}
ok(drawn <= 60, 'paused and still: at most one frame a second drawn (' + drawn + ' of 3600)');
ok(!box.needsRender(still), 'paused and still, drawn 16 ms ago: not drawn');
// each reason alone draws the frame
['asked', 'playing', 'live', 'camMoved', 'timeMoved', 'shadows'].forEach((k) => ok(box.needsRender(Object.assign({}, still, { [k]: true })), k + ' alone draws the frame'));
ok(box.needsRender(Object.assign({}, still, { idleMs: 1000 })), 'a redraw 1 s after the last one');
ok(box.needsRender(Object.assign({}, still, { idleMs: Infinity })), 'never drawn yet: drawn');
// playing: every frame
let play = 0;
for (let f = 0; f < 600; f++) if (box.needsRender(Object.assign({}, still, { playing: true, timeMoved: true }))) play++;
ok(play === 600, 'playing: every frame drawn');
// 23.12.2026 (the user: a window in which nothing moves must not draw): the page's own frame (frameBody, cut out whole)
// over stand-ins at 144 frames/s - what is drawn with the cost readout on, with the shot view open, playing, unfocused
function page(over) {
  const vec = () => new Proxy(function () {}, { get: (o, k) => (k === 'x' || k === 'y' || k === 'z' ? 0 : vec()), apply: () => vec() });
  const P = Object.assign({ now: 0, drawn: 0, queries: 0, focus: true, fx: 0, stepped: 0 }, over);
  const el = {}, noop = () => {};
  const b = P.b = { Math, Float64Array, Date, performance: { now: () => P.now }, document: { hasFocus: () => P.focus }, host: { game: !!P.game, canSend: () => !!P.game },
    $: (id) => el[id] || (el[id] = { textContent: '' }), CSM: { redraws: [0, 0, 0], overlays: [0, 0, 0] },
    camera: { fov: 55, aspect: 1, updateMatrixWorld: noop, matrixWorld: { elements: new Array(16).fill(0) } },
    BullbaCostRun: { picks: () => true }, autoRate: null, AUTO_REST: 3000, costLive: { frame: noop, drew: () => { P.pictures = (P.pictures || 0) + 1; } }, timerExt: { TIME_ELAPSED_EXT: 1 },
    gl: { createQuery: () => { P.queries++; return {}; }, beginQuery: noop, endQuery: noop, deleteQuery: () => { P.queries--; } },
    renderer: { info: { render: { calls: 1, triangles: 1 } } }, drawView: () => { P.drawn++; }, step: () => { P.stepped++; return P.fx; }, fmt: String, window3s: () => [], quant: () => 0,
    playing: false, speed: 1, t: 10, tEnd: 1000, costRun: null, benchBusy: false, sheetOn: null, shotView: null, battle: {}, costOn: false, costQ: [], costCpu: [], cpuTimes: [], intervals: [],
    lastFrame: 0, lastList: 0, lastMeter: 0, picFrame: 0, picRate: 60, inputPending: [], falling: [], dApplied: 0, dEvents: [] };
  ['followRatio', 'dragFrame', 'keyMove', 'sendBusy', 'hoverStep', 'fitDepth', 'cutUpdate', 'fpSight', 'placePointMarks', 'inputApplied', 'costTick', 'renderList', 'showCountdown', 'togglePlay', 'costStand'].forEach((k) => { b[k] = noop; });
  vm.createContext(b);
  const vars = /  var renderAsked = true, lastRenderAt[^\n]*\n  var lastChangeAt[^\n]*\n/.exec(SRC)[0];
  vm.runInContext(vars + ['requestRender', 'needsRender', 'restsUnseen', 'camChanged', 'frameBody'].map(cut).join('\n'), b);
  P.run = (seconds, each) => { const from = P.drawn; for (let i = 0, n = Math.round(seconds * 144); i < n; i++) { P.now += 1000 / 144; if (each) each(P.now); b.costQ.length = 0; b.frameBody(P.now); } return P.drawn - from; };
  return P;
}
{
  let P = page(); P.b.costOn = true; P.run(1);
  const q = P.queries, cpu = P.b.costCpu.length, still = P.run(10);
  ok(still >= 9 && still <= 11, 'the readout on, a still scene: once a second, not every frame (' + still + ' in 10 s)');
  ok(P.queries === q && P.b.costCpu.length === cpu, 'and nothing timed meanwhile: the last figures stay', [P.queries - q]);
  P.b.requestRender(); P.run(0.1);
  ok(P.queries === q + 1 && P.b.costCpu.length === cpu + 1, 'one input: one picture, timed');
  P.b.camera.fov = 50; let drawn = P.run(0.1, () => { P.b.camera.fov += 0.1; });
  ok(drawn === 14 && P.queries >= q + 1 + 13, 'the camera moving: every frame, timed from its second one', [drawn, P.queries - q]);
}
{
  // a flash fades on the wall clock while the battle stands, and is drawn once more when it is out
  const P = page(); P.run(1); P.fx = 1; const lit = P.run(0.5); P.fx = 0; const out = P.run(0.5);
  ok(lit === 72 && out === 1, 'a flash: drawn while it fades, once without it', [lit, out]);
  P.b.falling.push([]); ok(P.run(5) <= 5, 'a plant half fallen when the battle was paused draws nothing');
}
{
  // the shot view: open and still, closed again, with something to finish
  const P = page(); let work = false;
  P.b.shotView = { working: () => work, paint() {}, overlay() {}, clamp: (a, b) => b };
  P.run(1); const n = P.run(10); ok(n <= 11, 'the shot view open, nothing moving in it (or closed since): once a second (' + n + ' in 10 s)');
  work = true; ok(P.run(0.5) === 72, 'something of it to finish: every frame'); work = false;
}
{
  // no focus: the installed program and a browser rest wholly half a minute after the last change, the game does not
  let P = page({ focus: false }); P.b.costOn = true;
  const settle = P.run(31), rest = P.run(60);
  ok(settle >= 25 && settle <= 33 && rest === 0, 'unfocused and still: nothing drawn once what arrives late had its time', [settle, rest]);
  P.b.requestRender(); ok(P.run(0.1) === 1, 'a change is drawn all the same');
  P.b.playing = true; ok(P.run(2) === 288, 'a battle that plays is drawn without focus too');
  P = page({ focus: false, game: true }); P.run(31); ok(P.run(10) >= 9, 'in the game the redraw once a second stays');
  P = page({ focus: true }); P.run(31); ok(P.run(10) >= 9, 'and in front');
}
{
  const P = page(); P.b.costRun = { frame: () => 'draw', part() {} }; ok(P.run(1) === 144, 'Measure draws every frame');
  P.b.costRun = null; P.b.benchBusy = true; ok(P.run(1) === 144, 'the bench too');
}
// the flashes alive on the wall clock (fxStep, cut out): a ricochet's piece stands still in a pause and is not one of them
{
  const V = () => { const v = { x: 0, y: 0, z: 0 }; ['set', 'applyMatrix4', 'sub', 'transformDirection', 'addScaledVector', 'normalize', 'copy', 'cross'].forEach((k) => { v[k] = () => v; }); v.dot = () => 0; return v; };
  let now = 0, put = 0;
  const part = { updateWorldMatrix() {}, matrixWorld: {} };
  const hit = new Array(24).fill(0); hit[0] = 5; hit[6] = 2;
  const b = { Math, performance: { now: () => now }, fxU: { uScale: {}, uMin: {} }, glowScale: () => 1, camera: {}, FX_MIN: 1, ratioSet: 1, fxWall: {}, fxWallT: 0, hitsOn: true, fxMuzzles: [], fxHits: [hit], fxById: {},
    MUZ_LIFE: 0.14, HIT_LIFE: 0.6, fxFirst: () => 0, fxWhyNot: () => null, fxClass: (c) => c, fxPart: () => part, fxPut: (n) => { put++; return n + 1; }, fxRand: () => 0.5, dmgStep() {}, markU: { uTime: {} }, fxMarkMeshes: [],
    fxGeo: { setDrawRange() {}, attributes: { position: {}, fxc: {}, fxs: {} } }, fxV: V(), fxN: V(), fxF: V(), fxR: V(),
    RIC_PIECES: 1, NP_PIECES: 2, RIC_PIECE_SIZE: 1, NP_PIECE_SIZE: 1, RIC_PIECE_LIFE: 0.6, NP_PIECE_LIFE: 0.45, RIC_PIECE_V0: 1, NP_PIECE_V0: 1, RIC_PIECE_V1: 1, NP_PIECE_V1: 1 };
  vm.runInNewContext(cut('fxAge') + cut('fxStep') + 'this.fxStep = fxStep;', b);
  const first = b.fxStep(5.05); now = 400; put = 0; const later = b.fxStep(5.05);
  ok(first === 1 && later === 0 && put > 0, 'paused at a ricochet: its flash ends, its piece is still there and asks for nothing', [first, later, put]);
}
// what the shot view has to finish (shot-view.js working, cut out)
{
  const SV = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'shot-view.js'), 'utf8'), at = SV.indexOf('function working('), body = SV.slice(at, SV.indexOf('\n    }\n', at.valueOf()) < 0 ? SV.indexOf('\r\n    }\r\n', at) + 8 : SV.indexOf('\n    }\n', at) + 6);
  const engine = {}, b = { isFinite, alt: false, altOk: () => b.alt, ptr: { fresh: false, clientX: 1 } };
  vm.runInNewContext(body + 'this.working = working;', b);
  const S = (over) => { b.S = Object.assign({ row: {}, mode: 'hits', viewer: { engine, poseStale: false }, lineEngine: engine, lineJob: null, alt: null, posed: true, painted: true }, over); return b.working(); };
  ok(!S() && !S({ row: null, lineJob: {} }) && !S({ mode: 'wait' }) && !S({ painted: false, lineJob: {} }), 'still, closed, being read, its target not drawn: nothing');
  ok(S({ lineJob: {} }) && S({ lineEngine: null }) && S({ viewer: { engine, poseStale: true } }), 'a figure, a new engine, a pose to take over');
  b.alt = true;
  ok(S() && S({ alt: { on: true, fine: false } }) && S({ alt: { on: true, fine: true, job: {} } }) && !S({ alt: { on: true, fine: true } }) && !S({ alt: { on: false, fine: false } }), 'the aim circle: until its fine figure stands');
  b.ptr.fresh = true; ok(S({ alt: { on: true, fine: true } }), 'and with the pointer');
}
// 23.12.2026: pictures a second by itself ("auto"), the page's whole frame at the browser's 60 with the real counter and rule;
// the game and the mod are stand-ins: so many game frames a second at so many pictures (his 2560x1440, README A5 / A6)
async function auto() {
  const CR = require('../web/playback/cost-run.js');
  const HIS = (pics) => (pics > 50 ? 19 : pics > 35 ? 45 : pics > 5 ? 47 : 110);
  function game(o) {
    const P = page({ game: true }), b = P.b, sent = [], timers = [], sel = { value: 'auto' };
    let file = null, ids = 0;
    P.sent = sent; P.game = Object.assign({ fps: HIS, front: true, silent: false }, o);
    Object.assign(b, { BullbaCostRun: CR, costOn: false, fullOn: () => true, costSend: (m) => sent.push(Object.assign({ at: P.now }, m)) });
    Object.assign(b.renderer, { domElement: { width: 2560, height: 1440 } });
    b.costLive = new CR.Live({ id: () => 'v' + (++ids), later: (fn, ms) => timers.push({ fn, at: P.now + ms }), facts: () => ({}), read: () => Promise.resolve(file),
      send: (m) => { sent.push(m); m.at = P.now; if (m.step === 'live' && m.n && !P.game.silent) { const f = P.game.fps(m.pics); file = { run: m.run, n: m.n, front: P.game.front, game: { fps: f, p50: 1000 / f, p95: 1600 / f } }; } },
      show: (g, span, front) => { if (span) b.rateHear(g, span, front); } });
    const drew = b.costLive.drew.bind(b.costLive); b.costLive.drew = () => { P.pictures = (P.pictures || 0) + 1; drew(); };
    const own = b.$; b.$ = (id) => (id === 'sel-rate' ? sel : own(id));
    const from = SRC.indexOf("  $('sel-rate').onchange"), to = SRC.indexOf("  $('sw-cost').onchange");
    assert.ok(from > 0 && to > from);
    vm.runInContext(SRC.slice(from, to), b);
    P.choose = (v) => { sel.value = v; sel.onchange.call(sel); };
    // seconds of frames at 60; the pictures drawn in them
    P.go = async (seconds) => {
      const was = P.pictures || 0;
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        P.now += 1000 / 60; b.frameBody(P.now);
        while (timers.length && timers[0].at <= P.now) { timers.shift().fn(); await new Promise((r) => setImmediate(r)); }
      }
      return (P.pictures || 0) - was;
    };
    P.moves = () => sent.filter((m) => m.step === 'rate').map((m) => m.to).join();
    P.choose('auto');
    return P;
  }
  let P = game(), b = P.b;
  ok(b.picRate === 40 && await P.go(60) <= 60 && P.sent.filter((m) => m.n).length <= 2, 'a still scene: at most one picture a second, and the counter rests', P.sent.length);
  const t0 = b.t; b.playing = true;
  const drawn = await P.go(60);
  ok(Math.abs(drawn - 2400) <= 2 && P.moves() === '', 'playing at 40, the game at 45: it stays', [drawn, P.moves()]);
  ok(Math.abs(b.t - t0 - 60) < 0.1, 'the battle clock keeps its speed', b.t - t0);
  ok(P.sent.filter((m) => m.n).every((m) => m.quiet), 'the readout off: no span wants a line of the log');
  P.game.fps = () => 110; await P.go(12);
  ok(P.moves() === '60' && await P.go(10) === 600, 'clear room: every picture', P.moves());
  { const i = P.sent.findIndex((m) => m.step === 'rate'), next = P.sent[i + 1]; ok(next.step === 'live' && next.at - P.sent[i].at < 40, 'the span that saw the change is closed at once', next); }
  P.game.fps = HIS; await P.go(4);
  ok(P.moves() === '60,40' && b.picRate === 40, 'the game behind: back within seconds', P.moves());
  b.renderer.domElement.width = 1920; await P.go(0.1);
  ok(b.autoRate.fresh && !Object.keys(b.autoRate.fails).length && b.picRate === 40, 'another picture size: judged from the start');
  // Measure: nothing of the counter runs beside it, and the rate waits
  b.costRun = { frame: () => 'draw', part() {} }; let n = P.sent.length; P.game.fps = () => 14;
  ok(await P.go(30) === 1800 && P.sent.slice(n).map((m) => m.step).join() === 'stop' && b.picRate === 40, 'Measure: every picture, the counter silent', P.sent.slice(n));
  b.costRun = null; await P.go(12);
  ok(b.picRate === 15, 'after it the rule goes on, down to the last step', P.moves());
  // the mod stops answering: from the last step back to 40, whatever its old file says
  P.game.silent = true; await P.go(12);
  ok(b.picRate === 40, 'old answers only: 40 again', P.moves());
  // the page hidden: no frames; the counter told, the old span's answer is nobody's, and it goes on when the page is back
  P = game(); b = P.b; b.playing = true; P.game.fps = () => 14; await P.go(2.2); b.costLive.stop('the page was hidden'); P.now += 600000; n = P.sent.length;
  ok(await P.go(1) > 0 && P.moves() === '' && P.sent[n].step === 'live' && P.sent[n].n === 0, 'back from hidden: a new count, nothing learnt of the time between', P.sent.slice(n));
  // the game not in front, a rate chosen by hand, outside the game
  P = game({ fps: () => 9, front: false }); P.b.playing = true; await P.go(60); ok(P.b.picRate === 40 && P.moves() === '', 'the game not in front: nothing learnt');
  P = game({ fps: () => 14 }); P.b.playing = true; P.choose('30'); ok(await P.go(10) === 300 && !P.sent.length, 'a rate chosen by hand stays, no counter');
  P.b.host.canSend = () => false; P.choose('auto'); ok(await P.go(10) === 600 && !P.sent.length && !P.b.autoRate, 'outside the game: every picture');
}
auto().then(() => process.stdout.write('test_render_on_demand: ok (' + checks + ' checks)\n'), (e) => { console.error(e); process.exit(1); });
