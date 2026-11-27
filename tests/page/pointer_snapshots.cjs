// Pointer bench (NOTEBOOK S1): still pictures of every kept mode on scripted, realistic hand movements (the owner 27.11:
// leading the cursor by hand is tiring and the numbers alone do not show how it looks). One picture per mode per
// movement: the hand's true path, where the imitated game feed sampled it, and the mode's point of every frame, tears
// and back steps marked; under it the window's own figures. Writes one self-contained page:
//   outputs/pointer-snapshots-2026-11-27.html
// and prints, per movement, the figures of the owner's three most promising modes (the same numbers the panels show).
// Above the pictures, one matrix (modes x movements) of the same figures over each movement's whole 30 s run; the same
// matrix is printed as a markdown table to paste into a chat.
// By hand:  node tests/page/pointer_snapshots.cjs
// Definitions of a tear and a back step: as in pointer_figures.cjs (the hand read the mode's lag earlier).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..', '..');
const box = { performance: { now: () => 0 }, setTimeout }; vm.createContext(box);
['web/frame.js', 'tests/page/pointer_bench.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), box, { filename: f }));
const B = box.PointerBench;
const OUT = path.join(root, 'outputs', 'pointer-snapshots-2026-11-27.html');
const DELAY = 17, SEED = 1, WARM = 1000, R = 180, STAR = [3, 34, 35];
// the whole run of a movement for the matrix: 30 s of seen frames after the first second; a frame counts as motion when
// the hand goes faster than 20 px/s (0.02 px/ms); the game's browser draws 60 frames a second
const RUN = 30000, MOVING = 0.02, FRAME_MS = 1000 / 60;
const hyp = Math.hypot, r1 = (v) => (v === null || !isFinite(v) ? null : Math.round(v * 10) / 10);
const pct = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

// ---- the hands: at(ms, out) -> the hand's place; win [t0, t1] - the window shown (in "seen" time) ----------------------
const figs = B.figures4([[300, 300], [300, 300], [400, 300], [300, 300]], R);
function scripted(fig, speed, style) {
  const h = B.scriptedHand([fig], {speed, style, laps: 1, rref: R});
  return {at: h.at, win: [WARM, WARM + h.dur]};
}
// minimum-jerk reach (the standard model of a human reach): s(u) = 10u^3 - 15u^4 + 6u^5
const mj = (u) => u * u * u * (10 - 15 * u + 6 * u * u);
function stroke() {
  const GO = 600, REST = 400, CYC = 2 * (GO + REST), X0 = 150, LEN = 700, Y = 300;
  const at = (ms, out) => {
    const u = ((ms % CYC) + CYC) % CYC;
    const s = u < GO ? mj(u / GO) : u < GO + REST ? 1 : u < 2 * GO + REST ? 1 - mj((u - GO - REST) / GO) : 0;
    out.x = X0 + LEN * s; out.y = Y; return out;
  };
  return {at, win: [CYC - 200, 2 * CYC - 200]};   // from 0.2 s of standing before the reach to 0.2 s after the return
}
// a long oval gone round with the speed swinging 300..1400 px/s once a second (arc length parameterised by a table)
function swing() {
  const A = 520, Bv = 190, CX = 600, CY = 300, N = 20000, cum = [0], px = [], py = [];
  for (let i = 0; i <= N; i++) { const u = i / N * 2 * Math.PI; px.push(CX + A * Math.cos(u)); py.push(CY + Bv * Math.sin(u)); if (i) cum.push(cum[i - 1] + hyp(px[i] - px[i - 1], py[i] - py[i - 1])); }
  const P = cum[N], VM = 0.85, VA = 0.55;   // px/ms: mean 850 px/s, swing +-550 px/s
  const at = (ms, out) => {
    const t = ms / 1000, s = ((1000 * (VM * t - VA / (2 * Math.PI) * Math.sin(2 * Math.PI * t))) % P + P) % P;
    let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const f = (s - cum[lo]) / (cum[hi] - cum[lo] || 1); out.x = px[lo] + (px[hi] - px[lo]) * f; out.y = py[lo] + (py[hi] - py[lo]) * f; return out;
  };
  return {at, win: [WARM, WARM + 2000]};
}
function small() {
  const r = 40, w = 120 / r / 1000;   // rad/ms: 120 px/s along a circle of 40 px
  return {at: (ms, out) => { out.x = 300 + r * Math.cos(w * ms); out.y = 300 + r * Math.sin(w * ms); return out; }, win: [WARM, WARM + 2 * Math.PI / w]};
}
const MOVES = [
  {id: 'tri', short: 'Треугольник', title: '1. Треугольник, как рукой, 800 пикс/с', what: 'Рука обводит треугольник: на углах замедляется и скругляет их маленькой дугой, скорость набирает и сбрасывает плавно, чуть дрожит на пиксель-два.', hand: () => scripted(figs[0], 800, 'hand')},
  {id: 'sq', short: 'Квадрат', title: '2. Квадрат, как рукой, 800 пикс/с', what: 'Рука обводит квадрат так же: замедляется на углах, скругляет их, чуть дрожит.', hand: () => scripted(figs[1], 800, 'hand')},
  {id: 'inf', short: 'Восьмёрка', title: '3. Восьмёрка, как рукой, 800 пикс/с', what: 'Рука ведёт восьмёрку, замедляясь там, где путь круче изгибается.', hand: () => scripted(figs[2], 800, 'hand')},
  {id: 'cir', short: 'Круг', title: '4. Круг, как рукой, 800 пикс/с', what: 'Рука ведёт круг радиусом 180 пикселей почти ровной скоростью, чуть дрожит.', hand: () => scripted(figs[3], 800, 'hand')},
  {id: 'stroke', short: 'Мах с остановками', title: '5. Прямой мах туда и обратно с остановками', what: 'Рука стоит, плавно разгоняется, проходит около 700 пикселей за 0,6 с, плавно тормозит до остановки, стоит 0,4 с и так же возвращается (обычная модель движения руки к цели).', hand: stroke},
  {id: 'swing', short: 'Овал, скорость качается', title: '6. Скорость качается на длинном овале', what: 'Рука ведёт длинный пологий овал, скорость плавно качается от 300 до 1400 пикселей в секунду, примерно один размах в секунду; показаны два размаха.', hand: swing},
  {id: 'small', short: 'Малый медленный круг', title: '7. Маленькие медленные движения', what: 'Рука ведёт маленький круг радиусом 40 пикселей со скоростью около 120 пикселей в секунду.', hand: small},
  {id: 'trifast', short: 'Быстрый треугольник', title: '8. Быстрый треугольник, как рукой, 1400 пикс/с', what: 'Тот же треугольник рукой, но почти вдвое быстрее.', hand: () => scripted(figs[0], 1400, 'hand')},
  {id: 'rails', short: 'Треугольник по рельсам', title: '9. Треугольник «как по рельсам» - неестественный трудный случай', what: 'Курсор идёт точно по контуру одной скоростью 800 пикселей в секунду и поворачивает на углах мгновенно - так рука не умеет, это самый трудный случай для предсказания.', hand: () => scripted(figs[0], 800, 'rails')},
];

// a 1 ms trace of whole pixels, as pointer_figures.cjs builds it
function trace(hand, ms) {
  const raw = {t: [], x: [], y: [], a: []}, frames = [], p = {x: 0, y: 0}; let px = NaN, py = NaN;
  for (let t = 0; t <= ms; t++) { hand.at(t, p); const x = Math.round(p.x), y = Math.round(p.y); if (x === px && y === py) continue; px = x; py = y; raw.t.push(t); raw.x.push(x); raw.y.push(y); raw.a.push(t); }
  for (let T = 3.1; T <= ms; T += 1000 / 60) frames.push(T);
  return {raw, frames, breaks: [], end: ms};
}
const q1 = (v) => Math.round(v * 10) / 10;

// The figures of mode c over the evaluated frames idx (indices into ev, in time order): median lag, tears, back steps,
// distance off the hand's path (largest and 95th percentile), frames in which the hand moves, a flag per frame.
// The same definitions serve a picture's short window and the whole run.
function stats(ev, truth, idx, c) {
  const p = {x: 0, y: 0}, q = {x: 0, y: 0}, o = {x: 0, y: 0}, a = {x: 0, y: 0}, b = {x: 0, y: 0};
  const lags = []; let moving = 0;
  idx.forEach((i) => {
    const s = ev.seen[i]; truth.at(s, p); truth.at(s + 5, q); truth.at(s - 5, o);
    const vx = (q.x - o.x) / 10, vy = (q.y - o.y) / 10, v2 = vx * vx + vy * vy, ex = ev.outs[i][c].x - p.x, ey = ev.outs[i][c].y - p.y;
    if (v2 > 0.01) lags.push(-(ex * vx + ey * vy) / v2);
    if (v2 > MOVING * MOVING) moving++;
  });
  const L = pct(lags, 0.5) || 0; let tears = 0, back = 0, worst = 0; const flag = [], offs = [];
  idx.forEach((i, k) => {
    const d = ev.off[c][i]; offs.push(d); if (d > worst) worst = d;
    let f = '0';
    if (k > 0 && ev.link[i] && idx[k - 1] === i - 1) {
      truth.at(ev.seen[i] - L, a); truth.at(ev.seen[i - 1] - L, b);
      const hx = a.x - b.x, hy = a.y - b.y, h = hyp(hx, hy), sx = ev.outs[i][c].x - ev.outs[i - 1][c].x, sy = ev.outs[i][c].y - ev.outs[i - 1][c].y, s = hyp(sx, sy);
      const isTear = s - h > Math.max(5, 0.5 * h), isBack = h > 1 && (sx * hx + sy * hy) / h < -3;
      if (isTear) tears++; if (isBack) back++;
      f = isTear ? 't' : isBack ? 'b' : '0';
    }
    flag.push(f);
  });
  return {L, tears, back, worst, off95: pct(offs, 0.95), moving, flag: flag.join('')};
}

function runMove(mv) {
  const hand = mv.hand(), [t0, t1] = hand.win, tr = trace(hand, Math.ceil(Math.max(t1, WARM + RUN) + 700));
  const res = B.evaluate(tr, {feed: 'game', delay: DELAY, seed: SEED, keep: true}), ev = res.ev, truth = new B.Truth(tr.raw);
  const idx = [], all = [];
  for (let i = 0; i < ev.seen.length; i++) { if (ev.seen[i] >= t0 && ev.seen[i] < t1) idx.push(i); if (ev.seen[i] >= WARM && ev.seen[i] < WARM + RUN) all.push(i); }
  const p = {x: 0, y: 0};
  const seenPts = idx.map((i) => { truth.at(ev.seen[i], p); return [p.x, p.y]; });
  const link = idx.map((i, k) => k > 0 && ev.link[i] && idx[k - 1] === i - 1);
  const modes = res.rows.map((row, c) => {
    const w = stats(ev, truth, idx, c), r = stats(ev, truth, all, c), per10 = (n) => r.moving ? n / (r.moving * FRAME_MS / 1000) * 10 : null;
    return {no: row.no, id: row.id, name: row.name, star: STAR.includes(row.no), lag: r1(w.L), tears: w.tears, back: w.back, off: r1(w.worst),
      run: {lag: r.L, tears: per10(r.tears), back: per10(r.back), offMax: r.worst, off95: r.off95, frames: all.length, moving: r.moving},
      pts: [].concat(...idx.map((i) => [q1(ev.outs[i][c].x), q1(ev.outs[i][c].y)])), flag: w.flag};
  });
  // the hand's path a little before the window (late modes' dots lie there) to just after it
  const path = []; for (let i = 0; i < tr.raw.t.length; i++) if (tr.raw.t[i] >= t0 - 200 && tr.raw.t[i] <= t1 + 20) path.push(tr.raw.x[i], tr.raw.y[i]);
  const f = ev.feed, samples = []; for (let i = 0; i < f.t.length; i++) if (f.t[i] >= t0 - 200 && f.t[i] <= t1) samples.push(f.x[i], f.y[i]);
  // one view for every mode of the movement: the path, widened to take in the modes' points, but no more than 35 %
  // of the path's size on each side (a point beyond is drawn as an arrow at the edge)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < path.length; i += 2) { x0 = Math.min(x0, path[i]); x1 = Math.max(x1, path[i]); y0 = Math.min(y0, path[i + 1]); y1 = Math.max(y1, path[i + 1]); }
  const size = Math.max(x1 - x0, y1 - y0), cap = 0.35 * size, lim = [x0 - cap, y0 - cap, x1 + cap, y1 + cap];
  let clipped = 0;
  modes.forEach((m) => { for (let i = 0; i < m.pts.length; i += 2) {
    const x = m.pts[i], y = m.pts[i + 1];
    if (x < lim[0] || x > lim[2] || y < lim[1] || y > lim[3]) clipped++;
    x0 = Math.max(lim[0], Math.min(x0, x)); x1 = Math.min(lim[2], Math.max(x1, x)); y0 = Math.max(lim[1], Math.min(y0, y)); y1 = Math.min(lim[3], Math.max(y1, y));
  } });
  const pad = 0.04 * size + 4; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  if (y1 - y0 < 0.22 * (x1 - x0)) { const c = (y0 + y1) / 2, h = 0.11 * (x1 - x0); y0 = c - h; y1 = c + h; }   // a flat stroke still gets some height
  return {id: mv.id, title: mv.title, what: mv.what, view: [q1(x0), q1(y0), q1(x1), q1(y1)], win: [Math.round(t0), Math.round(t1)], frames: idx.length,
    samples: samples.length / 2, path, sampleXY: samples, seen: [].concat(...seenPts.map((s) => [q1(s[0]), q1(s[1])])), link: link.map((l) => (l ? 1 : 0)).join(''),
    clipped, modes};
}

const data = MOVES.map(runMove);

// ---- the printed table: modes 3, 34, 35 ---------------------------------------------------------------------------
const lines = ['Window figures (the same as on the panels): lag ms | tears | back steps | furthest off the path px'];
data.forEach((d) => {
  lines.push(d.id.padEnd(8) + ' window ' + d.win[0] + '-' + d.win[1] + ' ms, ' + d.frames + ' frames, ' + d.samples + ' samples' + (d.clipped ? ', points beyond the view: ' + d.clipped : ''));
  d.modes.filter((m) => m.star).forEach((m) => lines.push('   ' + String(m.no).padStart(2) + '  lag ' + String(m.lag).padStart(6) + '  tears ' + String(m.tears).padStart(3) + '  back ' + String(m.back).padStart(3) + '  off ' + String(m.off).padStart(6)));
});
console.log(lines.join('\n'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---- the matrix: every kept mode on every movement, over the whole 30 s run -----------------------------------------
// The figures as shown (rounded), so the best mark agrees with what the eye reads: below 10 one decimal, else whole.
const fmt = (v) => { if (v === null || !isFinite(v)) return null; const a = Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v); return a === 0 ? 0 : a; };
const ru = (v) => (v === null ? '-' : String(v).replace('.', ','));
const modeNos = data[0].modes.map((m, c) => ({no: m.no, c})).sort((x, y) => x.no - y.no);
const cells = data.map((d) => d.modes.map((m) => ({lag: fmt(m.run.lag), tears: fmt(m.run.tears), back: fmt(m.run.back), off95: fmt(m.run.off95), offMax: fmt(m.run.offMax)})));
// best per column and figure: lag nearest to zero (a mode ahead of the hand is not better than one as far behind),
// fewest tears, smallest departure; no mark when every mode ties
const best = cells.map((col) => {
  const pick = (f, key) => { const v = col.map((x) => (x[key] === null ? Infinity : f(x[key]))), lo = Math.min(...v); return v.every((x) => x === lo) ? null : lo; };
  return {lag: pick(Math.abs, 'lag'), tears: pick((x) => x, 'tears'), off95: pick((x) => x, 'off95'), offMax: pick((x) => x, 'offMax')};
});
const isBest = (mi, x, key) => best[mi][key] !== null && (key === 'lag' ? Math.abs(x[key]) : x[key]) === best[mi][key];
const md = ['| Режим | ' + MOVES.map((m) => m.short).join(' | ') + ' |', '|---|' + MOVES.map(() => '---').join('|') + '|'];
modeNos.forEach(({no, c}) => {
  const m = data[0].modes[c];
  md.push('| ' + no + ' ' + m.id + ' | ' + cells.map((col) => { const x = col[c];
    return ru(x.lag) + ' мс · разр. ' + ru(x.tears) + ' · уход ' + ru(x.off95) + '/' + ru(x.offMax) + (x.back ? ' · назад ' + ru(x.back) : ''); }).join(' | ') + ' |');
});
console.log('\nWhole 30 s run of every movement (lag ms median; tears and back steps per 10 s of motion; off the path px, 95 % / largest):\n');
console.log(md.join('\n'));
const g = (on, s) => (on ? '<span class="best">' + s + '</span>' : s);
const matrixHtml = `<div class="box mx"><p>В каждой клетке - цифры режима за весь 30-секундный прогон движения (а не за короткий отрезок, как на картинках ниже): первая строка - отставание от руки в миллисекундах (середина по кадрам), «разр.» - разрывов следа на 10 секунд движения руки, «уход» - насколько точка отходит от пути руки в пикселях (у 95 % кадров не дальше первого числа, второе - наибольшее), «назад» - шагов назад на 10 секунд, строка есть, только если они были; зелёным в каждом столбце отмечено лучшее значение каждой цифры.</p>
<table><thead><tr><th>Режим</th>${MOVES.map((m) => `<th><a href="#${m.id}">${esc(m.short)}</a></th>`).join('')}</tr></thead><tbody>
${modeNos.map(({no, c}) => { const m = data[0].modes[c];
  return `<tr${m.star ? ' class="star"' : ''}><td class="mname">${esc(no + '. ' + m.name)}${m.star ? '<span class="badge">перспективный</span>' : ''}</td>` +
    cells.map((col, mi) => { const x = col[c];
      return '<td>' + '<div>' + g(isBest(mi, x, 'lag'), ru(x.lag) + ' мс') + '</div><div>разр. ' + g(isBest(mi, x, 'tears'), ru(x.tears)) + '</div><div>уход ' +
        g(isBest(mi, x, 'off95'), ru(x.off95)) + ' / ' + g(isBest(mi, x, 'offMax'), ru(x.offMax)) + ' px</div>' + (x.back ? '<div class="bad">назад ' + ru(x.back) + '</div>' : '') + '</td>'; }).join('') + '</tr>'; }).join('\n')}
</tbody></table></div>`;

// ---- the page ------------------------------------------------------------------------------------------------------
const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Режимы курсора: снимки</title>
<style>
  html, body { margin: 0; background: #14161a; color: #e6e6e6; font: 13px/1.45 "Segoe UI", sans-serif; }
  main { max-width: 1500px; margin: 0 auto; padding: 14px 16px 40px; }
  h1 { font-size: 18px; margin: 4px 0 8px; }
  h2 { font-size: 15px; margin: 26px 0 4px; color: #e6e6e6; }
  p { margin: 4px 0; }
  .dim { color: #8b93a1; }
  .box { background: #1a1d23; border: 1px solid #333a45; border-radius: 6px; padding: 8px 12px; margin: 8px 0; }
  .legend div { margin: 3px 0; display: flex; align-items: center; gap: 8px; }
  .legend canvas { flex: none; }
  nav a { color: #8ab4f8; margin-right: 14px; white-space: nowrap; text-decoration: none; }
  nav a:hover { text-decoration: underline; }
  .grid { display: flex; flex-wrap: wrap; gap: 10px; }
  .panel { width: 460px; max-width: 100%; box-sizing: border-box; background: #191c22; border: 1px solid #333a45; border-radius: 6px; padding: 6px 8px; cursor: zoom-in; }
  .panel.star { border: 2px solid #f0b72f; padding: 5px 7px; }
  .panel .name { font-weight: 600; min-height: 2.9em; }
  .badge { display: inline-block; background: #f0b72f; color: #14161a; font-size: 11px; font-weight: 700; border-radius: 3px; padding: 0 5px; margin-left: 6px; vertical-align: 1px; }
  .panel canvas { display: block; width: 100%; background: #101216; border-radius: 4px; margin: 4px 0; }
  .figs { color: #c9d1dc; }
  .figs b { color: #fff; }
  .figs .bad { color: #ff6b6b; }
  .mx table { width: 100%; border-collapse: collapse; font-size: 12px; line-height: 1.3; margin-top: 6px; }
  .mx th, .mx td { border: 1px solid #333a45; padding: 3px 5px; vertical-align: top; text-align: left; }
  .mx th { font-weight: 600; background: #1f232b; }
  .mx th a { color: #8ab4f8; text-decoration: none; }
  .mx th a:hover { text-decoration: underline; }
  .mx td { white-space: nowrap; color: #c9d1dc; }
  .mx td.mname { white-space: normal; min-width: 150px; max-width: 220px; color: #e6e6e6; }
  .mx tr.star td.mname { box-shadow: inset 3px 0 0 #f0b72f; padding-left: 8px; }
  .mx .best { color: #7ee787; font-weight: 700; }
  .mx .bad { color: #ff6b6b; }
  #big { display: none; position: fixed; inset: 0; background: rgba(10, 11, 14, .96); z-index: 10; cursor: zoom-out; padding: 12px 16px; box-sizing: border-box; flex-direction: column; }
  #big.on { display: flex; }
  #big canvas { align-self: center; background: #101216; border-radius: 4px; margin: 6px 0; }
</style></head><body><main>
<h1>Режимы курсора на заданных движениях руки: снимки</h1>
<div class="box">
<p><b>Как снято.</b> Рука движется по сценарию; игровая подача положений мыши имитирована так же, как на стенде: положение приходит раз в 16-30 мс, изредка с пропуском до 33-80 мс, время у каждого положения точное, генератор случайностей с одним и тем же началом (номер 1) - поэтому подача у всех режимов одна и та же. Кадров 60 в секунду. Кадр попадает на экран через 17 мс после того, как нарисован, - это оценка для игры, а не измерение. Точку каждого режима сравниваем с тем, где рука в момент, когда кадр ВИДЕН.</p>
<p>На каждой картинке - один и тот же отрезок времени, длиной в один полный обход фигуры (для маха - туда и обратно, для овала - два размаха скорости), взятый после первой секунды, чтобы режимы успели набрать данные. У всех режимов одного движения один масштаб, картинки можно сравнивать. Нажатие на картинку открывает её крупно; ещё нажатие или Esc - закрыть.</p>
</div>
<div class="box legend">
<div><canvas width="40" height="14" data-l="path"></canvas>путь, которым на самом деле шла рука</div>
<div><canvas width="40" height="14" data-l="smp"></canvas>где игра сообщила положение руки (длинный участок без меток - пропуск в подаче, он часто объясняет разрыв)</div>
<div><canvas width="40" height="14" data-l="dot"></canvas>точка режима в каждом кадре, соседние кадры соединены тонкой линией</div>
<div><canvas width="40" height="14" data-l="seen"></canvas>тонкая тусклая линия от точки режима к тому месту, где рука в момент показа кадра: её длина - отставание плюс ошибка</div>
<div><canvas width="40" height="14" data-l="tear"></canvas>разрыв: шаг точки от кадра к кадру длиннее шага руки больше чем на 5 пикселей и больше чем на половину</div>
<div><canvas width="40" height="14" data-l="back"></canvas>шаг назад: точка сдвинулась больше чем на 3 пикселя против движения руки</div>
<div><canvas width="40" height="14" data-l="edge"></canvas>точка ушла за край картинки (нарисована у края)</div>
<p class="dim">Под картинкой - цифры за этот отрезок: отставание (на сколько миллисекунд точка позади руки вдоль её движения, середина по кадрам), сколько кадров с разрывом, сколько шагов назад и дальше всего от пути руки в пикселях. Рамкой и меткой «перспективный» отмечены режимы 3, 34 и 35.</p>
</div>
${matrixHtml}
<nav class="box">${data.map((d) => `<a href="#${d.id}">${esc(d.title)}</a>`).join(' ')}</nav>
${data.map((d, mi) => `<section id="${d.id}"><h2>${esc(d.title)}</h2><p>${esc(d.what)}</p><p class="dim" data-scale="${mi}"></p>
<div class="grid">${d.modes.map((m, ci) => `<div class="panel${m.star ? ' star' : ''}" data-m="${mi}" data-c="${ci}"><div class="name">${esc(m.no + '. ' + m.name)}${m.star ? '<span class="badge">перспективный</span>' : ''}</div><canvas></canvas><div class="figs">${figs_(m)}</div></div>`).join('')}</div></section>`).join('\n')}
</main>
<div id="big"><div class="name" id="bigname"></div><canvas id="bigc"></canvas><div class="figs" id="bigfigs"></div></div>
<script>
var DATA = ${JSON.stringify(data)};
(function () {
  'use strict';
  var C = {path: 'rgba(200,205,215,.55)', smp: 'rgba(200,205,215,.85)', dot: '#00e5ff', seen: 'rgba(0,229,255,.16)', tear: '#ff4d4d', back: '#ff9f1a'};
  var PANEL_W = 442, PANEL_HMAX = 420;
  function scaleOf(d, w, hmax) { var v = d.view; return Math.min(w / (v[2] - v[0]), hmax / (v[3] - v[1])); }
  // draw one mode of one movement into a canvas of css size w x h (the view fitted, aspect kept)
  function draw(cv, d, m, w, hmax, big) {
    var v = d.view, k = scaleOf(d, w, hmax), cw = (v[2] - v[0]) * k, ch = (v[3] - v[1]) * k, r = window.devicePixelRatio || 1;
    cv.width = Math.round(cw * r); cv.height = Math.round(ch * r); cv.style.width = Math.round(cw) + 'px'; cv.style.height = Math.round(ch) + 'px';
    if (!big) cv.style.width = '100%', cv.style.height = 'auto';
    var g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, cw, ch);
    var X = function (x) { return (Math.max(v[0], Math.min(v[2], x)) - v[0]) * k; }, Y = function (y) { return (Math.max(v[1], Math.min(v[3], y)) - v[1]) * k; };
    var out = function (x, y) { return x < v[0] || x > v[2] || y < v[1] || y > v[3]; };
    var s = big ? 1.5 : 1, i, P = d.path, S = d.sampleXY, E = d.seen, Q = m.pts, n = Q.length / 2;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = C.path; g.lineWidth = 1 * s; g.beginPath();
    for (i = 0; i < P.length; i += 2) { if (i) g.lineTo(X(P[i]), Y(P[i + 1])); else g.moveTo(X(P[i]), Y(P[i + 1])); } g.stroke();
    g.fillStyle = C.smp; for (i = 0; i < S.length; i += 2) g.fillRect(X(S[i]) - 1 * s, Y(S[i + 1]) - 1 * s, 2 * s, 2 * s);
    g.strokeStyle = C.seen; g.lineWidth = 0.7 * s; g.beginPath();
    for (i = 0; i < n; i++) { g.moveTo(X(Q[2 * i]), Y(Q[2 * i + 1])); g.lineTo(X(E[2 * i]), Y(E[2 * i + 1])); } g.stroke();
    for (i = 1; i < n; i++) {
      if (d.link[i] !== '1') continue;
      var f = m.flag[i]; g.strokeStyle = f === 't' ? C.tear : f === 'b' ? C.back : C.dot; g.lineWidth = (f === '0' ? 0.8 : 1.6) * s; g.globalAlpha = f === '0' ? 0.7 : 1;
      g.beginPath(); g.moveTo(X(Q[2 * i - 2]), Y(Q[2 * i - 1])); g.lineTo(X(Q[2 * i]), Y(Q[2 * i + 1])); g.stroke();
    }
    g.globalAlpha = 1;
    for (i = 0; i < n; i++) {
      var x = Q[2 * i], y = Q[2 * i + 1], fl = m.flag[i], px = X(x), py = Y(y);
      g.fillStyle = fl === 't' ? C.tear : fl === 'b' ? C.back : C.dot;
      if (out(x, y)) { var a = Math.atan2(y - (v[1] + v[3]) / 2, x - (v[0] + v[2]) / 2), L = 7 * s; g.beginPath(); g.moveTo(px, py);
        g.lineTo(px - L * Math.cos(a - 0.45), py - L * Math.sin(a - 0.45)); g.lineTo(px - L * Math.cos(a + 0.45), py - L * Math.sin(a + 0.45)); g.closePath(); g.fill(); continue; }
      g.beginPath(); g.arc(px, py, (fl === '0' ? 1.9 : 2.6) * s, 0, 2 * Math.PI); g.fill();
    }
  }
  var panels = document.querySelectorAll('.panel');
  for (var p = 0; p < panels.length; p++) { var el = panels[p], d = DATA[+el.dataset.m]; draw(el.querySelector('canvas'), d, d.modes[+el.dataset.c], PANEL_W, PANEL_HMAX, false); }
  var sc = document.querySelectorAll('[data-scale]');
  for (p = 0; p < sc.length; p++) { var dd = DATA[+sc[p].dataset.scale], kk = scaleOf(dd, PANEL_W, PANEL_HMAX);
    sc[p].textContent = 'Отрезок ' + (dd.win[0] / 1000).toFixed(2).replace('.', ',') + '-' + (dd.win[1] / 1000).toFixed(2).replace('.', ',') + ' с, кадров ' + dd.frames + ', сообщений игры о положении ' + dd.samples + '. ' +
      (kk >= 1.05 ? 'Увеличено в ' + (Math.round(kk * 10) / 10).toString().replace('.', ',') + ' раза' : kk <= 0.95 ? 'Уменьшено в ' + (Math.round(10 / kk) / 10).toString().replace('.', ',') + ' раза' : 'Масштаб 1:1') + ' (на картинке без увеличения).' +
      (dd.clipped ? ' Точек за краем картинки: ' + dd.clipped + '.' : ''); }
  // the legend's little samples
  var lg = document.querySelectorAll('.legend canvas[data-l]');
  for (p = 0; p < lg.length; p++) { var g = lg[p].getContext('2d'), t = lg[p].dataset.l; g.lineCap = 'round';
    if (t === 'path') { g.strokeStyle = C.path; g.lineWidth = 1; g.beginPath(); g.moveTo(2, 7); g.lineTo(38, 7); g.stroke(); }
    if (t === 'smp') { g.strokeStyle = C.path; g.lineWidth = 1; g.beginPath(); g.moveTo(2, 7); g.lineTo(38, 7); g.stroke(); g.fillStyle = C.smp; [6, 15, 22, 34].forEach(function (x) { g.fillRect(x - 1, 6, 2, 2); }); }
    if (t === 'dot' || t === 'tear' || t === 'back') { var col = t === 'dot' ? C.dot : t === 'tear' ? C.tear : C.back; g.strokeStyle = C.dot; g.fillStyle = C.dot; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(4, 7); g.lineTo(14, 7); g.stroke(); [4, 14].forEach(function (x) { g.beginPath(); g.arc(x, 7, 1.9, 0, 7); g.fill(); });
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = t === 'dot' ? 0.8 : 1.6; g.beginPath(); g.moveTo(14, 7); g.lineTo(36, 7); g.stroke(); g.beginPath(); g.arc(36, 7, t === 'dot' ? 1.9 : 2.6, 0, 7); g.fill(); }
    if (t === 'seen') { g.strokeStyle = 'rgba(0,229,255,.35)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(6, 10); g.lineTo(34, 4); g.stroke(); g.fillStyle = C.dot; g.beginPath(); g.arc(6, 10, 1.9, 0, 7); g.fill(); }
    if (t === 'edge') { g.fillStyle = C.dot; g.beginPath(); g.moveTo(36, 7); g.lineTo(29, 3); g.lineTo(29, 11); g.closePath(); g.fill(); g.fillStyle = '#333a45'; g.fillRect(37, 0, 2, 14); }
  }
  var big = document.getElementById('big'), bigc = document.getElementById('bigc'), cur = null;
  function openBig(el) {
    var d = DATA[+el.dataset.m], m = d.modes[+el.dataset.c]; cur = el;
    document.getElementById('bigname').innerHTML = el.querySelector('.name').innerHTML + ' <span class="dim">- ' + d.title.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>';
    document.getElementById('bigfigs').innerHTML = el.querySelector('.figs').innerHTML;
    big.classList.add('on');
    var w = big.clientWidth - 32, h = big.clientHeight - 90; draw(bigc, d, m, w, h, true);
  }
  function closeBig() { big.classList.remove('on'); cur = null; }
  document.addEventListener('click', function (e) { if (big.classList.contains('on')) { closeBig(); return; } var el = e.target.closest && e.target.closest('.panel'); if (el) openBig(el); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeBig(); });
  window.addEventListener('resize', function () { if (cur) openBig(cur); });
})();
</script></body></html>
`;
function figs_(m) {
  const n = (v) => String(v).replace('.', ',');
  return 'отставание <b>' + n(m.lag) + '</b> мс; разрывов <b' + (m.tears ? ' class="bad"' : '') + '>' + m.tears + '</b>; шагов назад <b' + (m.back ? ' class="bad"' : '') + '>' + m.back + '</b>; дальше всего от пути <b>' + n(m.off) + '</b> пикс';
}
fs.mkdirSync(path.dirname(OUT), {recursive: true});
fs.writeFileSync(OUT, html);
console.log('\nwrote ' + OUT + ' (' + fs.statSync(OUT).size + ' bytes), panels ' + data.reduce((s, d) => s + d.modes.length, 0));
