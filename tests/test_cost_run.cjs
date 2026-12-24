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
  ok(CR.PHASES.map((p) => p.id).join().includes('plain,halfplain,strips,dot,'), 'the half and the strips after the plain colour');
  ok([['halfplain', 'half'], ['strips', 'strips']].every(([id, way]) => S.ways[id].slice(0, 2).every((w) => w === 'draw') && S.ways[id].slice(2).every((w) => w === way) && rows[idx(id)].pics === 0), 'half and strips: the scene stands, only they change');
  ok(CR.areas('half', 400, 201).join() === '0,100,400,101' && CR.areas('strips', 400, 200).join('|') === '0,0,400,8|0,192,400,8' && CR.areas('dot', 9, 9).join() === '0,0,32,32' && !CR.areas(undefined, 400, 200).length, 'the lower half; 8 px at either edge');
  ok([CR.viewWords(false, false), CR.viewWords(true, false), CR.viewWords(true, true), CR.viewWords(false, true)].join() === 'window,full screen,full screen new view,window new view', 'the view in words');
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
  const said = CR.conclusion(rows, games({ now: 30, plain: 27, halfplain: 20, strips: 18.04, still: 15, again: 31 }));
  ok(said === 'The game\u2019s frame time (median): 30.5 ms as set now, 27.0 ms with a plain colour alone, 20.0 ms with its lower half changing, 18.0 ms with two thin strips changing, 15.0 ms with nothing changing. The two measurements as set now differ by 1.0 ms.', 'the sentence gives figures', said);
  ok(!/cost|because|cause|hand/i.test(said), 'and claims no cause');
  const part = games({ now: 30 }); part[idx('strips')] = null;
  ok(!/strips/.test(CR.conclusion(rows, part)) && CR.conclusion(rows, null) === '', 'a phase the game did not count is left out; none without the game');
  const t = CR.table(rows, games({ now: 30, vehicles: 24, plain: 27, still: 15 })), cost = (tb, id) => tb.rows[idx(id)][6];
  ok(t.head[6][0] === 'costs, % of game frame time' && cost(t, 'vehicles') === '20 %' && cost(t, 'now') === '' && cost(t, 'again') === '± 0 %' && t.rows[0][1] === '33.3', 'costs by the game\'s frame time', t.rows[2]);
  const o = CR.table(rows, null);
  ok(o.head[6][0] === 'costs, % of GPU time' && cost(o, 'half') === '40 %' && cost(o, 'still') === '100 %' && o.rows[0][1] === '-' && o.note === '', 'outside the game: costs by the GPU, no game column, no sentence', o.rows[idx('half')]);
}
// fewer pictures a second: which of the browser's 60 frames draw
{
  const drawn = (rate, gap, n) => Array.from({ length: n || 60 }, (_, i) => CR.picks(i, rate, gap || 16.7));
  const count = (a) => a.filter(Boolean).length, holes = (a) => Math.max(...a.map((x, i) => (x ? 0 : a[i + 1] === false ? 2 : 1)));
  ok(count(drawn(60)) === 60, 'at 60 every frame');
  ok(count(drawn(40)) === 40 && drawn(40, 0, 6).join() === 'false,true,true,false,true,true' && holes(drawn(40)) === 1, '40: two of three, evenly');
  ok(count(drawn(30)) === 30 && drawn(30, 0, 4).join() === 'false,true,false,true', '30: every second one');
  ok(count(drawn(40, 0, 6000)) === 4000, 'still two of three after minutes');
  ok(count(drawn(40, 33.4)) === 60 && count(drawn(30, 33.4)) === 60, 'a page slower than the pictures wanted leaves none out');
}
// the automatic rate: a game by its measured frames a second at each rate (outputs/igb-delivery-2026-12-23, A5, A6), a span
// every 1.5 s of motion
{
  const play = (A, o) => { // o.fps(rate, s): the game's frames at this rate; o.p95: of its median interval
    const moves = [];
    for (let i = 0; i < (o.s || 60) / 1.5; i++) {
      A.t = (A.t || 0) + 1500;
      const pageFps = o.page || 60, f = o.fps(A.rate, (i + 1) * 1.5), g = f ? { fps: f, p50: 1000 / f, p95: (o.p95 || 1.6) * 1000 / f } : null;
      const m = A.hear(A.t, g, { pageFps, pics: o.pics !== undefined ? o.pics : Math.min(A.rate, pageFps) }, 'front' in o ? o.front : true);
      if (m) moves.push(Object.assign({ at: A.t / 1000 }, m));
    }
    return moves;
  };
  const auto = () => { const A = new CR.AutoRate(); A.see('2560x1440 full'); return A; };
  const path_ = (m) => m.map((x) => x.to).join();
  ok(CR.RATES.join() === '60,40,30,20,15' && new CR.AutoRate().rate === 40, 'the steps; it starts at 40');
  const big = { 60: 19, 40: 45, 30: 47, 20: 60, 15: 75 };
  let A = auto(), m = play(A, { fps: (r) => big[r], s: 3600 });
  ok(!m.length && A.rate === 40, 'his full screen, 45 game frames at 40 pictures: an hour with no change', m);
  A = auto(); m = play(A, { fps: (r, s) => (r === 40 ? [42.1, 49.5, 45.2, 47.7][(s / 1.5) % 4] : big[r]), s: 600 });
  ok(!m.length, 'nor with its spans between 42 and 50', m);
  A = auto(); A.rate = 30; m = play(A, { fps: (r) => big[r], s: 30 });
  ok(path_(m) === '40' && !A.trial, 'and from 30 it comes back to 40', m);
  A = auto(); m = play(A, { fps: (r, s) => ({ 60: 49, 40: [63.8, 73.4, 65.7, 67.9][(s / 1.5) % 4], 30: 80 })[r], s: 3600 });
  ok(!m.length, 'his 2355x1101, 64-73 at 40: no clear room, no try', m);
  // room at 40, none at 60: straight back, each next try later than the one before
  A = auto(); m = play(A, { fps: (r) => (r === 60 ? 49 : 90), s: 7200 });
  const ups = m.filter((x) => x.to === 60).map((x) => x.at), downs = m.filter((x) => x.to === 40).map((x) => x.at), waits = ups.slice(1).map((x, i) => x - downs[i]);
  ok(ups.length === downs.length && downs.every((d, i) => d - ups[i] === 1.5), 'a rate that does not hold: back at the first span', m.slice(0, 4));
  ok(waits[0] >= 60 && waits[1] >= 120 && waits[2] >= 240 && waits[3] >= 480 && waits.slice(4).every((w) => w >= 900 && w < 905) && ups.length <= 12, 'tried again after 1, 2, 4, 8, then 15 minutes', waits);
  ok(A.rate === 40 && A.see('2355x1101') && A.rate === 40 && !Object.keys(A.after).length && !A.see('2355x1101'), 'another picture size: judged from the start, once');
  // fast games: one with clear room, one held at 60 of its own (its frames even), one held at 30
  A = auto(); m = play(A, { fps: () => 110, s: 600 });
  ok(path_(m) === '60' && m[0].at <= 6 && A.rate === 60, 'a fast game: 60 within seconds, and it stays', m);
  A = auto(); ok(path_(play(A, { fps: () => 59.9, p95: 1.05, s: 600 })) === '60', 'a game held at 60 with even frames too');
  A = auto(); ok(!play(A, { fps: () => 59.9, p95: 1.6, s: 600 }).length, 'the same 60 unevenly: no clear room');
  A = auto(); m = play(A, { fps: () => 30, p95: 1.05, s: 3600 });
  ok(path_(m) === '30', 'a game held at 30: 30, once', m);
  // slow games
  A = auto(); m = play(A, { fps: () => 14, s: 3600 });
  ok(path_(m) === '30,20,15' && m[2].at <= 9, 'a game at 14 whatever the page does: down to the last step in seconds, and no flipping', m);
  A = auto(); m = play(A, { fps: (r) => ({ 60: 10, 40: 33, 30: 37, 20: 45, 15: 50 })[r], s: 3600 });
  ok(path_(m) === '30', 'a little behind at 40, steady at 30', m);
  A = auto(); m = play(A, { fps: (r, s) => (Math.round(s / 1.5) % 10 === 0 ? 30 : 45), s: 600 });
  ok(!m.length, 'one weak span now and then changes nothing', m);
  // recovers
  A = auto(); m = play(A, { fps: (r, s) => (s < 20 ? 12.5 : 110), s: 300 });
  ok(A.rate === 60 && m.filter((x) => x.to < x.from).length === 3 && m[m.length - 1].at < 120, 'a game that recovers: up again step by step', m);
  // the game not in front: nothing learnt, whether the mod says so or only its frames do
  A = auto(); ok(!play(A, { fps: () => 9, front: false, s: 600 }).length && !play(A, { fps: () => 9, front: null, s: 600 }).length && !play(A, { fps: () => 20, front: false, s: 600 }).length && A.rate === 40, 'the game not in front');
  // figures missing: START again, never stuck low or high
  A = auto(); play(A, { fps: () => 14, s: 30 }); m = play(A, { fps: () => 0, s: 30 });
  ok(path_(m) === '40' && m[0].why === 'no figures of the game', 'no figures any more: from 15 back to 40', m);
  A = auto(); while (A.rate !== 60) play(A, { fps: () => 110, s: 1.5 });
  ok(path_(play(A, { fps: () => 0, s: 1.5 })) === '40', 'a try at 60 with no answer: back at once');
  // the scene still for a part of a span: nothing said of the rate; the page itself slower than the rate: judged by what it sent
  A = auto(); ok(!play(A, { fps: () => 20, pics: 10, s: 600 }).length, 'half a span of motion is not judged');
  A = auto(); ok(!play(A, { fps: () => 25, page: 25, s: 600 }).length && path_(play(A, { fps: () => 14, page: 25, s: 6 })).startsWith('20'), 'a slow page');
}
// the cost readout's running figures: a span every 3 s, the mod's answer shown, silent while the readout rests
async function live() {
  const sent = [], shown = [], timers = []; let ids = 0, answer = null;
  const L = new CR.Live({ id: () => 'v' + (++ids), send: (m) => sent.push(m), later: (fn) => timers.push(fn), facts: () => ({ w: 1920 }),
    read: () => (answer ? Promise.resolve(answer) : Promise.reject(new Error('no file'))), show: (g) => shown.push(g) });
  let now = 1000;
  const frames = (n, on, each) => { for (let i = 0; i < n; i++) { now += 16; L.frame(now, 16, on); if (each) each(i); } };
  const told = async () => { timers.splice(0).forEach((f) => f()); await new Promise((r) => setTimeout(r, 0)); };
  frames(300, false); L.drew(); L.moved(20);
  ok(!sent.length, 'nothing with the readout off');
  frames(1, true);
  ok(sent.length === 1 && sent[0].step === 'live' && sent[0].n === 0, 'its first word begins the count in the game');
  frames(188, true, (i) => { if (i % 2) L.drew(); if (i < 10) L.moved(i === 9 ? 50 : 16); });
  const m = sent[1];
  ok(sent.length === 2 && m.run === 'v1' && m.n === 1 && m.w === 1920 && Math.abs(m.pageFps - 62.5) < 0.1 && Math.abs(m.pics - 31.2) < 0.5, 'a span: page frames, pictures drawn, the view', m);
  ok(m.moves === 10 && m.moveP50 === 16 && m.moveMax === 50, 'the pointer\'s intervals', m);
  await told(); ok(shown.pop() === null, 'no file yet: no figure');
  answer = { run: 'v1', n: 2, game: { fps: 44 } }; frames(188, true);
  ok(sent[2].n === 2 && sent[2].moves === 0 && sent[2].moveP50 === null && sent[2].pics < 0.5, 'the next span begins empty', sent[2]);
  await told(); ok(shown.pop().fps === 44, 'the game\'s frames a second read back');
  frames(376, true); timers.shift(); await told(); ok(shown.pop() === null, 'an answer two spans old is not shown');
  answer = { run: 'old', n: 4, game: { fps: 9 } }; frames(188, true); await told(); ok(shown.pop() === null, 'nor another run\'s');
  frames(188, true); frames(1, false);
  ok(sent[sent.length - 1].step === 'stop' && shown.pop() === null, 'the readout off (or a cost run): the mod told, the figure gone');
  const n = shown.length; answer = { run: 'v1', n: 6, game: { fps: 1 } }; await told(); frames(5, false);
  ok(shown.length === n && sent[sent.length - 1].step === 'stop' && sent.filter((x) => x.step === 'stop').length === 1, 'and nothing after it');
  frames(1, true); ok(sent[sent.length - 1].run === 'v2', 'on again: a new run');
  // the automatic rate's use of it: shorter spans, quiet ones; a cut ends the span at the next frame and drops the answers still out
  const heard = []; L.o.show = (g, span, front) => heard.push([g, span, front]);
  const quick = (k) => { for (let i = 0; i < k; i++) { now += 16; L.frame(now, 16, true, 1000, true); L.drew(); } };
  quick(63); let s = sent[sent.length - 1];
  ok(s.n === 1 && s.quiet === true, 'a span of the length asked for, quiet', s);
  answer = { run: 'v2', n: 1, game: { fps: 50 }, front: true }; await told();
  ok(heard.length === 1 && heard[0][1] === s && heard[0][2] === true, 'the answer with the span it belongs to', heard);
  quick(63); await told();
  ok(heard.length === 2 && heard[1][0].fps === 50 && heard[1][1] === null, 'the same answer again: its span is handed on once only');
  quick(63); answer = { run: 'v2', n: 3, game: { fps: 9 }, front: true }; L.cut(); await told();
  ok(heard[2][1] === null, 'an answer from before the cut belongs to nobody', heard[2]);
  const cutAt = sent.length; quick(1); s = sent[sent.length - 1];
  ok(sent.length === cutAt + 1 && s.quiet && !timers.length, 'the open span ended at the next frame, unread', s);
  quick(63); answer = { run: 'v2', n: s.n + 1, game: { fps: 44 }, front: true }; await told();
  ok(heard[3][1] && heard[3][1].n === s.n + 1, 'the next one counts', heard[3]);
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
  const part = src.slice(src.indexOf('  // THE READOUT\'S RUNNING FIGURES'), src.indexOf('  // ------------------------------------------------------------------ ground bench (round 5)'));
  const el = () => ({ children: [], style: {}, hidden: true, textContent: '', appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, remove() { this.gone = true; } });
  const els = {}, on = {}, body = el(), sent = [], cast = [], ratios = [];
  const words = (e) => (e.textContent || '') + (e.children || []).map(words).join('|');
  const box = { console, Math, Date, Promise, Object, setTimeout, BullbaCostRun: CR, T: { Color: function () {}, Vector3: function () {} }, performance: { now: () => box.clock }, clock: 0,
    $: (id) => els[id] || (els[id] = el()), document: { createElement: el, createTextNode: (x) => ({ textContent: x }), body, addEventListener: (n, f) => { on[n] = f; }, hidden: false },
    window: { innerWidth: 400, innerHeight: 200, addEventListener: (n, f) => { on[n] = f; } }, brStack() {}, requestRender() {}, shadowDirty() {}, setFollow(r) { box.follow = r; }, togglePlay() { box.playing = !box.playing; }, fullOn: () => true, NEW_VIEW: false,
    battle: { meta: { map: '34_redshire' } }, benchBusy: false, sheetOn: null, shotView: { active: () => box.shot }, shot: false, t: 299.5, tEnd: 300, playing: false, speed: 4, follow: null,
    cam: { yaw: 1, dist: 35.04 }, camGoal: { yaw: 1 }, shadowsOn: true, castShadows(v) { box.shadowsOn = v; cast.push(v); }, vehicles: [{ visible: true }, { visible: false }], timerExt: null,
    layers: { terrain: { visible: true }, visual: { visible: true }, objects: { visible: false }, trees: { visible: true }, bushes: { visible: true }, vehicles: { visible: true } },
    gl: { fenceSync: () => null }, costPicture: 0, picRate: 40, autoRate: null, fp: null, camHeld: false,
    camera: { position: { x: 10.04, y: 20, z: -30 }, getWorldDirection: () => ({ x: 1, y: 0, z: 0 }) },
    renderer: { ratio: 2, domElement: { width: 200, height: 100 }, info: { render: { triangles: 5, calls: 1 } }, getPixelRatio() { return this.ratio; }, setPixelRatio(v) { this.ratio = v; ratios.push(v); },
      getClearAlpha: () => 1, getClearColor() {}, setRenderTarget() {}, setClearColor() {}, clear() { box.costPicture++; } },
    host: { canSend: () => true, send: (n, m) => { sent.push(m); return Promise.resolve(); } },
    waitFor: (test, look) => look(), loadData: () => Promise.resolve({ run: sent[0].report.run, games: CR.PHASES.map((p, i) => [i, { fps: 40, p50: p.id === 'still' ? 10 : 25, p95: 30, longest: 50 }]) }) };
  vm.createContext(box); vm.runInContext(part, box);
  const view = (els['sel-picture'] = { value: '75' }, vm.runInContext('costView()', box));
  ok(view.w === 200 && view.pageW === 400 && view.picture === 75 && view.rate === 40 && view.x === 10 && view.z === 30 && view.dist === 35 && view.yaw === 90 && view.pitch === 0 && view.vehicles === 1, 'the view as it is told: game axes, what was chosen', view);
  ok(Object.keys(view).length + 15 <= 40, 'a span fits the 40 fields of a report');
  const frame = () => { box.clock += 16; if (box.playing) { box.t += 0.016 * box.speed; if (box.t >= box.tEnd) box.ranOut = true; }
    if (!vm.runInContext('!!costRun', box)) return false;
    box.now = box.clock;
    vm.runInContext("var way = costRun.frame(now, 16); if (way !== 'draw') costStand(way); else if (costRun) { costRun.part('shadows'); costRun.part('view'); costRun.part(null); }", box); return true; };
  box.shot = true; els['cost-measure'].onclick();
  ok(!vm.runInContext('costRun', box) && /shot view/.test(words(els['cost-run'])), 'not in the shot view');
  box.shot = false; els['cost-measure'].onclick();
  ok(/Measuring 1 of 13: as set now/.test(words(els['cost-run'])) && els['cost-measure'].textContent === 'Stop', 'it says where it is');
  while (frame());
  await new Promise((r) => setTimeout(r, 20));
  const back = () => box.t === 299.5 && box.speed === 4 && box.playing === false && box.shadowsOn && box.renderer.ratio === 2 && !box.layers.objects.visible && ['terrain', 'visual', 'trees', 'bushes', 'vehicles'].every((k) => box.layers[k].visible);
  ok(back() && !box.ranOut, 'everything as it was; near the end of the battle the moment lies earlier, so it never ran out');
  ok(cast.join() === 'false,true' && ratios.join() === '1,2' && box.costPicture > 100 && body.children.length === 3 && els.view.children.length === 1 && body.children.concat(els.view.children).every((m) => m.gone && /^rgb/.test(m.style.background)), 'shadows, size, plain colour, the strips, the small square and, under the panels, the half: each once and taken away', [cast, ratios]);
  ok(body.children.map((m) => m.style.top).join() === '0px,192px,0px' && els.view.children[0].style.top === '100px', 'each at its place');
  const said = words(els['cost-run']);
  ok(/Measured at 200x100, full screen, every picture drawn \(60 a second\)/.test(said) && /costs, % of game frame time/.test(said) && /25\.0 ms as set now, .*10\.0 ms with nothing changing/.test(said), 'the table and the sentence', said.slice(-200));
  ok(sent.every((m) => m.action === 'playbackReport' && m.report.kind === 'cost' && Object.keys(m.report).length <= 40), 'the mod takes 40 fields of a report at most');
  els['cost-measure'].onclick(); for (let i = 0; i < 130; i++) frame();
  on.change();
  ok(back() && els['cost-run'].hidden && els['cost-measure'].textContent === 'Measure' && sent[sent.length - 1].report.step === 'stop', 'a control used in the middle: stopped, everything as it was');
}
live().then(glue).then(() => console.log('ok - cost run: ' + checks + ' checks'), (e) => { console.error(e); process.exit(1); });
