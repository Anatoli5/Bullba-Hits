'use strict';
// The user's case (26.11): "I feel no difference when I switch modes" (tests/page/pointer_bench.html, the live view).
// Does the drawn cursor really differ between modes? Run by hand: node tests/page/pointer_modes_differ.cjs [px/s] [ids].
// The same scripted hand (a circle, about 900 px/s) under several modes of the live view; every 40 ms: how far the drawn
// cursor is from the hand's newest position, and how far behind along the motion.
const path = require('path'), root = path.join(__dirname, '..', '..').split(path.sep).join('/'), {launch} = require('./cdp.cjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await launch({width: 1600, height: 1000});
  if (!b) { console.log('SKIP'); return; }
  try {
    const page = await b.open('file:///' + root + '/tests/page/pointer_bench.html');
    await sleep(400);
    const ev = (s) => page.evaluate(s);
    const move = (x, y) => page.send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: Math.round(x), y: Math.round(y)});
    await move(900, 400); await ev("document.getElementById('feel').click()");
    const speed = Number(process.argv[2] || 900), R = 250, w = speed / R;   // rad/s
    const seen = {};
    for (const id of (process.argv[3] || 'newest,ease,track,line2s20,line2s80,rs12,rs5b').split(',')) {
      // the page lists only the modes the owner kept; a rejected id has no radio button there
      if (!(await ev(`!!document.querySelector('#algs input[value=${id}]')`))) { console.log(id.padEnd(10) + ' not on the page (rejected by the owner), skipped'); continue; }
      await ev(`(function(){var r=document.querySelector('#algs input[value=${id}]');r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      const t0 = Date.now(), d = [], lag = []; let last = 0;
      while (Date.now() - t0 < 3000) {
        const a = (Date.now() - t0) / 1000 * w; await move(980 + R * Math.cos(a), 420 + R * Math.sin(a));
        if (Date.now() - last > 40 && Date.now() - t0 > 600) {
          last = Date.now();
          const s = JSON.parse(await ev("(function(){var L=window.PointerBenchPage.live(),n=L.t.length;return JSON.stringify({m:L.mark,x:L.x[n-1],y:L.y[n-1]});})()"));
          if (s.m) { const ah = Math.atan2(s.y - 420, s.x - 980), am = Math.atan2(s.m.y - 420, s.m.x - 980); let da = ah - am; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; d.push(Math.hypot(s.m.x - s.x, s.m.y - s.y)); lag.push(da / w * 1000); }
        }
        await sleep(3);
      }
      const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
      seen[id] = med(lag);
      console.log(id.padEnd(10) + ' cursor to hand ' + med(d).toFixed(1).padStart(6) + ' px, behind the hand ' + med(lag).toFixed(1).padStart(6) + ' ms  (' + d.length + ' readings)');
    }
    console.log('errors: ' + JSON.stringify(page.errors));
    if (seen.ease !== undefined && seen.line2s20 !== undefined && !(seen.ease - seen.line2s20 > 20)) { console.log('FAIL: the modes do not differ: ease ' + seen.ease + ' ms, line2s20 ' + seen.line2s20 + ' ms behind the hand'); process.exitCode = 1; }
    else console.log('pointer modes differ: OK');
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
