// web/host.js no3d (23.12.2026): a browser without WebGL is said over the scene; in the game a button asks the mod to open
// the page outside it ('openOutside'), outside the game there is no button. Both pages use it where the scene is made.
const fs = require('fs'), path = require('path'), assert = require('assert');
const WEB = path.join(__dirname, '..', 'web'), read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const src = read('host.js'), at = src.indexOf('  host.no3d=function'), end = src.indexOf('\n  };', at) + 5;
assert(at > 0 && end > at, 'host.no3d is in host.js');
const element = () => ({ kids: [], setAttribute() {}, appendChild(e) { this.kids.push(e); } });
function run(game) {
  const sent = [], host = { canSend: () => game, send: (c, p) => { sent.push([c, p]); return Promise.resolve(); } }, box = element();
  new Function('host', 'game', 'document', src.slice(at, end))(host, game, { createElement: element });
  host.no3d(box, 'replays');
  return { box, sent, kids: box.kids[0].kids };
}
const inGame = run(true), out = run(false);
assert.strictEqual(inGame.kids.length, 2); inGame.kids[1].onclick();
assert.deepStrictEqual(inGame.sent, [['bullba_hits', { action: 'openOutside', page: 'replays' }]]);
assert.strictEqual(out.kids.length, 1, 'outside the game: words only');
// the 3D scene of Replays that cannot be made: told, and the error is not swallowed
const pb = read('playback/playback.js'), a = pb.indexOf('  var renderer;\n'), b = pb.indexOf('  renderer.setPixelRatio', a);
assert(a > 0 && b > a, 'the renderer is made under a guard');
const told = [], T = { WebGLRenderer: function () { throw new Error('no webgl'); } }, H = { no3d: (e, p) => told.push(p) };
assert.throws(() => new Function('T', '$', 'window', 'BullbaHost', pb.slice(a, b))(T, () => ({}), { BullbaHost: H }, H), /no webgl/);
assert.deepStrictEqual(told, ['replays']);
console.log('no 3D: ok');
