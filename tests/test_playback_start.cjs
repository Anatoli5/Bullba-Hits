// The replay viewer's start and its countdown (28.11 after 1.39, the user): a battle opened plays by itself, a page that
// carries a moment (the full-screen switch's state, a shot link) keeps it; while the replay's time is before the battle's
// start the seconds left show at the top centre, hidden from the start on. And the bar's start-over and play / pause
// buttons are icons. The code under test is cut out of web/playback/playback.js by name.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const PB = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback', 'playback.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'web', 'playback.html'), 'utf8');
let passed = 0;
function ok(cond, what, got) { assert.ok(cond, what + (got !== undefined ? ' (got ' + JSON.stringify(got) + ')' : '')); passed++; }
function cut(from, to) { const a = PB.indexOf(from), b = PB.indexOf(to, a); assert.ok(a > 0 && b > a, from + ' found'); return PB.slice(a, b); }
const box = {};
vm.runInNewContext(cut('  function countdownAt', '  // end countdownAt') + cut('  function autoStart', '  // end autoStart') +
  '\nthis.countdownAt = countdownAt; this.autoStart = autoStart;', box);

// E: the countdown - battle start 30.4 s into the replay (the start of period 3, playback.js tBattle)
const start = 30.4;
ok(box.countdownAt(0, start) === 31, 'at the replay\'s start: 31 s left (counted up, as the game shows whole seconds)', box.countdownAt(0, start));
ok(box.countdownAt(20.4, start) === 10 && box.countdownAt(20.5, start) === 10 && box.countdownAt(29.5, start) === 1, 'counting down: 10 at 20.4 s, 1 in the last second');
ok(box.countdownAt(start, start) === null && box.countdownAt(100, start) === null, 'from the battle\'s start on: hidden');
ok(box.countdownAt(0, 0) === null, 'no start known: no countdown');
ok(/tBattle = p3 \? p3\[0\] : 0;/.test(PB) && /var n = battle \? countdownAt\(t, tBattle\) : null;/.test(PB), 'it reads the page\'s one battle start (tBattle), no second derivation');
ok(/<div id="countdown" hidden>/.test(HTML) && /#countdown \{[^}]*top:72px[^}]*pointer-events:none/.test(HTML), 'its element at the top centre, hidden until needed, never in the way of a click');
ok(/showCountdown\(\); \}/.test(PB), 'refreshed with the time read-out');

// F: autostart
ok(box.autoStart({ battle: 'b1' }) === true, 'a battle opened from the list or the mods list: plays by itself');
ok(box.autoStart({ battle: 'b1', at: '120.00', cam: '1,2,3,0,0,50', play: '0' }) === false, 'the full-screen switch\'s state (paused): kept as carried');
ok(box.autoStart({ battle: 'b1', at: '120.00', play: '1' }) === false, 'a carried moment playing: restoreView plays it, not this');
ok(box.autoStart({ battle: 'b1', shot: 's:1' }) === false, 'a shot link (Hits, the carried shot view): the shot view runs its episode');
const boot = PB.indexOf('      restoreView();'), shot = PB.indexOf('      openShotParam();', boot), auto = PB.indexOf('if (!MAPV && autoStart(params) && !playing) togglePlay();');  // 21.12: a map opened without a replay has no time to play
ok(boot > 0 && shot > boot && auto > shot, 'it runs once at the boot, after the carried state and the shot link are applied');

// D: icons, one button each
const play = /<button id="play" type="button" aria-label="Play" title="Play&#10;[^"]*"><svg[^>]*>[\s\S]*?<\/svg><\/button>/.exec(HTML);
const restart = /<button id="restart" type="button" aria-label="Start over" title="Start over&#10;[^"]*"><svg[^>]*>[\s\S]*?<\/svg><\/button>/.exec(HTML);
ok(play && restart && HTML.indexOf('id="restart"') < HTML.indexOf('id="play"'), 'start over and play: icon buttons with tooltips, start over first');
ok(!/<button id="play"[^>]*>Play<\/button>/.test(HTML) && !/textContent = playing \? 'Pause' : 'Play'/.test(PB), 'no words on the play button any more');
ok(/function togglePlay\(\) \{ playing = !playing; playLook\(\); \}/.test(PB), 'the icon follows every toggle (button, Space, the shot view, the end of the replay)');
ok(/\$\('restart'\)\.onclick = function \(\) \{ var s = \$\('slider'\); s\.value = 0; s\.oninput\(\); \};/.test(PB), 'start over seeks through the time bar\'s own handler: playing or paused stays');
// the bar's one clock (28.11 after 1.39, the user): the time from the replay's start; no battle-time read-out beside it
const bar = /<div id="bar" class="panel">([\s\S]*?)<\/div>/.exec(HTML);
ok(bar && (bar[1].match(/<span id="time"/g) || []).length === 1 && !/battle/i.test(bar[1].replace(/title="[^"]*"/g, '')), 'the bar has one time read-out');
ok(/\$\('time'\)\.textContent = fmt\(t\);/.test(PB) && !/'  \(battle ' \+ fmt/.test(PB), 'it shows the time from the replay start alone');
ok(/#time \{[^}]*min-width:3em/.test(HTML) && /#bar input\[type=range\] \{ flex:1;/.test(HTML), 'its room goes to the time bar (it grows into it)');
console.log('playback start: ' + passed + ' passed');
