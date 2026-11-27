// Pointer bench (NOTEBOOK S1): one scripted pass through the page's two live screens in a windowless browser - by eye
// (arrows and the wheel step the mode, Space does nothing) and measured (Space starts and stops, four drags, a row, Delete).
// Saves no file. By hand: node tests/page/pointer_page_pass.cjs ; the last line must be `errors: []`.
'use strict';
const path = require('path'), root = path.join(__dirname, '..', '..').split(path.sep).join('/'), {launch} = require('./cdp.cjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await launch({width: 1600, height: 1000});
  if (!b) { console.log('SKIP'); return; }
  try {
    const page = await b.open('file:///' + root + '/tests/page/pointer_bench.html');
    await sleep(400);
    const ev = (s) => page.evaluate(s);
    const move = (x, y, buttons) => page.send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: Math.round(x), y: Math.round(y), button: buttons ? 'left' : 'none', buttons: buttons || 0});
    const key = async (k, code, vk) => { await page.send('Input.dispatchKeyEvent', {type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk}); await page.send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk}); await sleep(150); };
    const state = () => ev("JSON.stringify({cls: document.body.className, mode: (document.getElementById('now').textContent.match(/режим (\\d+)/) || [])[1], run: !!(window.PointerBenchPage.live() && window.PointerBenchPage.live().run), rows: window.PointerBenchPage.runs().length, res: getComputedStyle(document.getElementById('liveres')).display, startShown: getComputedStyle(document.getElementById('start').parentNode).display, nextShown: getComputedStyle(document.getElementById('lnext').parentNode).display})");
    for (let i = 0; i < 40; i++) { await move(700 + i * 5, 500); await sleep(4); }
    // ---- by eye
    await ev("document.getElementById('feel').click()"); await sleep(100);
    console.log('feel, entered:      ' + await state());
    await key('ArrowRight', 'ArrowRight', 39); await key('ArrowRight', 'ArrowRight', 39);
    console.log('feel, two arrows:   ' + await state());
    await key(' ', 'Space', 32);
    console.log('feel, Space:        ' + await state());
    await page.send('Input.dispatchMouseEvent', {type: 'mouseWheel', x: 900, y: 500, deltaX: 0, deltaY: 120}); await sleep(250);
    for (let i = 0; i < 60; i++) { await move(700 + i * 6, 400 + i * 3); await sleep(4); }
    console.log('feel, wheel + move: ' + await state() + ' mark ' + await ev("!!window.PointerBenchPage.live().mark"));
    // the script leads the mouse: A turns it on (hand-like), again (rails), again (off); the hand's samples grow with no mouse move
    const hand = () => ev("JSON.stringify({auto: window.PointerBenchPage.auto() && window.PointerBenchPage.auto().style, samples: window.PointerBenchPage.live().t.length, mark: !!window.PointerBenchPage.live().mark})");
    await key('a', 'KeyA', 65); await sleep(700);
    console.log('feel, A:            ' + await hand());
    await key('ArrowRight', 'ArrowRight', 39); await sleep(400);
    console.log('feel, A + arrow:    ' + await hand() + ' ' + await state());
    await key('a', 'KeyA', 65); await sleep(500);
    console.log('feel, A again:      ' + await hand());
    await key('a', 'KeyA', 65); await sleep(300);
    console.log('feel, A third:      ' + await hand());
    await key('Escape', 'Escape', 27);
    console.log('feel, Esc:          ' + await state());
    // ---- measured
    await ev("document.getElementById('meas').click()"); await sleep(100);
    console.log('meas, entered:      ' + await state());
    await key('ArrowRight', 'ArrowRight', 39);
    console.log('meas, arrow:        ' + await state());
    await key(' ', 'Space', 32);
    console.log('meas, Space:        ' + await state());
    let cur = {x: 1000, y: 500};
    for (let n = 0; n < 4; n++) {
      const k = JSON.parse(await ev("JSON.stringify(window.PointerBenchPage.live().run.task)"));
      for (let i = 1; i <= 30; i++) { await move(cur.x + (k.ox - cur.x) * i / 30, cur.y + (k.oy - cur.y) * i / 30); await sleep(5); }
      await sleep(250);
      await page.send('Input.dispatchMouseEvent', {type: 'mousePressed', x: Math.round(k.ox), y: Math.round(k.oy), button: 'left', buttons: 1, clickCount: 1});
      for (let i = 1; i <= 40; i++) { await move(k.ox + (k.bx - k.ox) * i / 40, k.oy + (k.by - k.oy) * i / 40 + 12 * Math.sin(i / 40 * Math.PI), 1); await sleep(5); }
      await sleep(250);
      await page.send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: Math.round(k.bx), y: Math.round(k.by), button: 'left', buttons: 0, clickCount: 1});
      await sleep(80); cur = {x: k.bx, y: k.by};
    }
    console.log('meas, 4 drags done: ' + await ev("JSON.stringify(window.PointerBenchPage.live().run.done.map(function (d) { return [Math.round(d.ms), d.straight, Math.round(d.extra), Math.round(d.dev), Math.round(d.drop)]; }))"));
    await key(' ', 'Space', 32);
    console.log('meas, Space again:  ' + await state());
    console.log('row: ' + await ev("JSON.stringify(window.PointerBenchPage.runs()[0])"));
    console.log('hands kept: ' + await ev("JSON.stringify(window.PointerBenchPage.hands().map(function (h) { return [h.alg, h.raw.t.length, h.frames.length, h.drags.length]; }))"));
    await key('Delete', 'Delete', 46);
    console.log('meas, Delete:       ' + await state());
    await key('Escape', 'Escape', 27);
    console.log('meas, Esc:          ' + await state());
    console.log('errors: ' + JSON.stringify(page.errors));
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
