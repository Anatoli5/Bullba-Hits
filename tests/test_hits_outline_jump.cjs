// Two defects of build 1.37 the owner saw in Hits (28.11):
// (a) the Grid lines of the outer layers (running gear, screens, the gun's zero-damage parts: viewer.js externalLayer) were
//     drawn opaque light grey whatever the Grid sliders said. With no outer style set (setOuterOutline never called, as in
//     Hits) they take the sliders' brightness and opacity, as every line did in 1.36; a style set later applies to them alone.
//     Run on the REAL viewer.js updateOutline / applyOutline over a stand-in THREE.
// (b) the jump to Bullba Replays stood in the heading's line by the battle tile; it belongs beside the Collision model tile,
//     in the model tile's overlay row (#model-tile's parent). The REAL app.js placeReplayLink, cut out of the page.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');
const {takeFunction} = require(path.join(__dirname, '..', 'tools', 'verdicts_offline.cjs'));
let passed = 0;
function ok(name, fn) { fn(); passed++; process.stdout.write('ok   ' + name + '\n'); }

// ---- (a) ------------------------------------------------------------------------------------------------------------
class Color { constructor(r, g, b) { this.r = r === undefined ? 1 : r; this.g = g === undefined ? 1 : g; this.b = b === undefined ? 1 : b; } setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; } }
class Material { constructor(p) { this.color = new Color(); this.opacity = 1; Object.assign(this, p || {}); } dispose() {} }
class Geometry { setAttribute(k, v) { this[k] = v; } dispose() {} }
class Mesh { constructor(g, m) { this.geometry = g; this.material = m; this.children = []; this.visible = true; } add(c) { this.children.push(c); } }
const THREE = {Color, MeshBasicMaterial: Material, BufferGeometry: Geometry, Float32BufferAttribute: function (a) { this.array = a; }, Mesh, DoubleSide: 2};
const win = {performance: {now: () => 0}, THREE};
win.window = win;
vm.runInNewContext(fs.readFileSync(path.join(WEB, 'viewer.js'), 'utf8'), win);
const V = win.ArmorViewer;
const tri = (part) => ({part, a: [0, 0, 0], b: [1, 0, 0], c: [0, 1, 0], armor: {armor: 20}});
function scene() {
  const v = {engine: {triangles: [tri(1), tri(0), tri(2)]}, samples: [tri(1)], outline: null, outlineDepth: null,
    outlineStyle: {brightness: .15, opacity: .06}, showOutline: true, root: {add() {}}, draw() {}};
  Object.setPrototypeOf(v, V.prototype);
  v.updateOutline();
  return v;
}
const rgb = (m) => [m.color.r, m.color.g, m.color.b];
ok('with no outer style set, the outer layers\' lines take the Grid sliders\' brightness and opacity (as in 1.36)', () => {
  const v = scene();
  assert.ok(v.outlineOuter, 'the outer lines are a mesh of their own');
  assert.strictEqual(v.outlineOuter.geometry.position.array.length, 9, 'one outer triangle (part 0, the running gear)');
  assert.deepStrictEqual(rgb(v.outlineOuter.material), [.15, .15, .15]);
  assert.strictEqual(v.outlineOuter.material.opacity, .06);
  assert.deepStrictEqual(rgb(v.outline.material), [.15, .15, .15]);
  v.setOutline(.4, .3);
  assert.deepStrictEqual(rgb(v.outlineOuter.material), [.4, .4, .4], 'a slider move reaches the outer lines too');
  assert.strictEqual(v.outlineOuter.material.opacity, .3);
});
ok('a set outer style applies to the outer lines alone; null follows the sliders again', () => {
  const v = scene();
  v.setOuterOutline(.62, 1);
  assert.deepStrictEqual(rgb(v.outlineOuter.material), [.62, .62, .62]);
  assert.strictEqual(v.outlineOuter.material.opacity, 1);
  assert.deepStrictEqual(rgb(v.outline.material), [.15, .15, .15], 'the main armour keeps the sliders');
  assert.strictEqual(v.outline.material.opacity, .06);
  v.setOuterOutline(null);
  assert.deepStrictEqual(rgb(v.outlineOuter.material), [.15, .15, .15]);
  assert.strictEqual(v.outlineOuter.material.opacity, .06);
});

// ---- (b) ------------------------------------------------------------------------------------------------------------
const app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
function dom() {
  const byId = {};
  function node(id) {
    const n = {children: [], parentNode: null,
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      insertBefore(c, ref) { c.parentNode = this; const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, c); return c; },
      remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; if (byId[this._id] === this) delete byId[this._id]; },
      classList: {list: [], add(k) { this.list.push(k); }},
      get id() { return this._id; }, set id(v) { this._id = v; byId[v] = this; }};
    if (id) n.id = id;
    return n;
  }
  const line = node('heading-line'), pick = node('heading-pick'), battle = node('battle-pick');
  line.appendChild(pick); pick.appendChild(battle);
  const row = node('model-row'), head = node('model-head'), tile = node('model-tile');
  row.appendChild(head); head.appendChild(tile); head.appendChild(node('fun-mode-toggle'));
  return {byId, node, line, head, tile};
}
function place(d, state) {
  const make = new Function('$', 'current', 'selected', 'poseDetached', 'replayShot', 'Rows', 'openPlayback', 'scheduleLayout', 'LAYOUT_MODS',
    takeFunction(app, 'placeReplayLink') + '\nreturn placeReplayLink;');
  const Rows = {openLink: () => d.node()};
  return make((id) => d.byId[id] || null, state.current, state.selected, false, () => ({at: 1}), Rows, () => {}, () => {}, 4);
}
ok('the jump link stands in the model tile\'s overlay row, right before the Collision model tile, not in the heading line', () => {
  const d = dom(), run = place(d, {current: {id: 'b', hits: [{id: 7}]}, selected: 7});
  run(); run();
  const link = d.byId['hits-replay-link'];
  assert.ok(link, 'a link while a hit with a replay is selected');
  assert.strictEqual(link.parentNode, d.head, 'its parent is the model tile\'s row');
  assert.strictEqual(d.head.children.indexOf(link) + 1, d.head.children.indexOf(d.tile), 'next to the tile');
  assert.ok(d.line.children.indexOf(link) < 0 && d.head.children.filter((c) => c === link).length === 1, 'one link, not in the heading');
  assert.ok(link.classList.list.indexOf('view-jump') >= 0, 'the same button look');
});
ok('no link without a selected hit', () => {
  const d = dom(); place(d, {current: {id: 'b', hits: [{id: 7}]}, selected: null})();
  assert.strictEqual(d.byId['hits-replay-link'], undefined);
});
process.stdout.write('test_hits_outline_jump: ' + passed + ' passed\n');
