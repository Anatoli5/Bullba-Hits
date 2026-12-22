// The user's case, 21.12.2026 (build 1.66, Bullba Hits in the game): the page showed no vehicle and wrote
// "aimRecorded is not a function". web/app.js had gained a function aimRecorded() (Config's default, BACKLOG 162) while the
// same scope already held `var aimRecorded` (the recorded aiming circle's figure): the variable's value replaced the
// function, and the first call threw. The tests that cut functions out of a page file by name cannot see this, so this
// one reads the page files whole: in one scope a name is declared once - as a function or as a variable, not both.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
let checks = 0;
function clashes(file, pad) {
  const lines = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').split(/\r?\n/);
  const fns = new Map(), vars = new Map(), out = [];
  lines.forEach(function (line, i) {
    // one scope at a time: declarations at the file's own level (pad '') or inside its one wrapping function (pad two spaces)
    let m = new RegExp('^' + pad + 'function ([A-Za-z_$][\\w$]*)\\s*\\(').exec(line);
    if (m) { if (fns.has(m[1])) out.push(m[1] + ': function twice, lines ' + fns.get(m[1]) + ' and ' + (i + 1)); else fns.set(m[1], i + 1); return; }
    m = new RegExp('^' + pad + '(?:var|let|const) (.*)$').exec(line);
    if (!m) return;
    const names = [], first = /^([A-Za-z_$][\w$]*)/.exec(m[1]);
    if (first) names.push(first[1]);
    // further declarators of the same statement: `, name =` outside brackets and strings is enough for these files
    const plain = m[1].replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''");
    let depth = 0, at = 0;
    for (let k = 0; k < plain.length; k++) {
      const c = plain[k];
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
      else if (c === ';' && depth === 0) break;
      else if (c === ',' && depth === 0) { const n = /^\s*([A-Za-z_$][\w$]*)\s*(?:=|,|;|$)/.exec(plain.slice(k + 1)); if (n) names.push(n[1]); }
    }
    names.forEach(function (n) { if (!vars.has(n)) vars.set(n, i + 1); });
  });
  vars.forEach(function (at, n) { if (fns.has(n)) out.push(n + ': function at line ' + fns.get(n) + ' and variable at line ' + at); });
  return out;
}
// every page file of ours (the vendored libraries are not ours to keep in order)
const WEB = path.join(__dirname, '..', 'web');
const FILES = [];
(function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (e) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'vendor') walk(full); }
    else if (/\.js$/.test(e.name) && !/\.min\.js$/.test(e.name)) FILES.push(path.relative(path.join(__dirname, '..'), full).replace(/\\/g, '/'));
  });
})(WEB);
assert.ok(FILES.indexOf('web/app.js') >= 0 && FILES.indexOf('web/playback/playback.js') >= 0 && FILES.length > 20, 'the page files are found'); checks++;
FILES.forEach(function (file) {
  const found = clashes(file, '').concat(clashes(file, '  '));
  assert.deepStrictEqual(found, [], file + ': a name declared both as a function and as a variable in the file\'s scope');
  checks++;
});
// his case by name: the Config default's test is a function, the circle's figure is a variable, under different names
const APP = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
assert.ok(/^ {2}var aimRecorded = null;/m.test(APP) && !/^ {2}function aimRecorded\(/m.test(APP), 'aimRecorded is the circle\'s figure alone'); checks++;
console.log('ok - scope names: ' + checks + ' checks');
