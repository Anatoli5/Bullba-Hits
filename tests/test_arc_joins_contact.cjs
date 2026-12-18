// D-146 (the user 17.12.2026 on 1.54): "a tracer with its head torn off" - in the scene rebuilt from the replay the dashed
// flight ended beside the contact the arrowhead stands on. His hit: battle 8450680664751107, hit 40 (Prokhorovka 15.12
// 21:52:10), 4.2 cm apart; the same numbers here. RED on 1.54.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), say = console.warn; console.warn = function () {};
const THREE = require(path.join(ROOT, 'web', 'vendor', 'three.min.js')); console.warn = say;
const win = {performance: {now: () => 0}, THREE: THREE}; win.window = win;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'viewer.js'), 'utf8'), win);
const V = win.ArmorViewer, I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const origin = [0, 0.1, 1.8], velocity = [0, -50, -920], stop = {position: [0, 0, 0]}, contact = new THREE.Vector3(0.042, 0, 0);
const pts = [{pos: contact, line: new THREE.Vector3(0, 0, 1), dir: new THREE.Vector3(0, 0, 1)}]; pts.anchor = 0;
const flight = V.shellPath(pts, {tracer: {origin: origin, velocity: velocity, gravity: 9.81}, stop: stop}, I, true);
const end = flight.points[flight.points.length - 1], start = flight.points[0];
assert.ok(end.distanceTo(contact) < 1e-9, 'the flight ends on the contact, ' + end.distanceTo(contact).toFixed(3) + ' m off');
assert.ok(start.distanceTo(new THREE.Vector3(0, 0.1, -1.8)) < 0.01, 'and still leaves from where the tracer does');
console.log('ok test_arc_joins_contact');
