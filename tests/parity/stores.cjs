// The comparison base of the Hits port to JavaScript (BACKLOG 131, 17.12.2026): the player's own battles whose replay file
// is still there and whose results of every step the mod's Python stored. Read only: nothing here writes to the game folder.
//   const S = require('./stores.cjs');
//   for (const b of S.battles()) { b.id; b.replay (path of the .wotreplay); b.store() -> {records, statics, scenes, poses,
//     stream, ...} (replay_run.pack_store's JSON); b.published() -> the battle file Hits reads (undefined when absent) }
//   S.differences(mine, theirs, {tolerance, limit}) -> ['path: mine | theirs', ...]
// The folder: BULLBA_CFG, else the installed game's. Local only: a machine without it gets an empty list.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const CFG = process.env.BULLBA_CFG || 'C:/Games/World_of_Tanks_NA/mods/configs/local.armor_inspector';
const REPLAYS = path.join(CFG, '../../../replays');

function dataFile(file) {           // ArmorInspectorData.receive([key, value])
  const text = fs.readFileSync(file, 'utf8');
  return JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')')))[1];
}
function battles(limit) {
  const list = path.join(CFG, 'data/replay-files.js');
  if (!fs.existsSync(list)) return [];
  const rows = dataFile(list).files.map(function (f) {
    return { id: f.battle, replay: path.join(REPLAYS, f.file), store: () => JSON.parse(zlib.inflateSync(fs.readFileSync(path.join(CFG, 'replay', f.battle + '.records.z'))).toString('utf8')),
      published: function () { const p = path.join(CFG, 'data/battles', f.battle + '.js'); return fs.existsSync(p) ? dataFile(p) : undefined; } };
  }).filter((b) => b.id && fs.existsSync(b.replay) && fs.existsSync(path.join(CFG, 'replay', b.id + '.records.z')));
  return limit ? rows.slice(0, limit) : rows;
}
function differences(a, b, options) {
  const o = Object.assign({ tolerance: 1e-6, limit: 20 }, options), out = [];
  const show = (v) => { const s = JSON.stringify(v); return s === undefined ? 'absent' : s.length > 90 ? s.slice(0, 90) + '...' : s; };
  (function walk(x, y, at) {
    if (out.length >= o.limit || x === y) return;
    if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > o.tolerance * Math.max(1, Math.abs(y))) out.push(at + ': ' + x + ' | ' + y); return; }
    if (x && y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y)) {
      new Set(Object.keys(x).concat(Object.keys(y))).forEach((k) => walk(x[k], y[k], at + '/' + k)); return;
    }
    out.push(at + ': ' + show(x) + ' | ' + show(y));
  })(a, b, '');
  return out;
}
// The part models the mod wrote (data/models): Exporter.model_ref's key of a resource for a battle's client, and the
// model file of a key (moved from scene.cjs 17.12.2026; scene.cjs and build.cjs use it). Read only.
//   const { modelRef, modelDocument } = S.models(); modelRef(resource, clientVersionText) -> key; modelDocument(key)
let modelsMade = null;
function models() {
  if (modelsMade) return modelsMade;
  const crypto = require('crypto');
  const DATA = path.join(CFG, 'data'), MODELS = path.join(DATA, 'models');
  const sha = (kind, text) => crypto.createHash(kind).update(text, 'utf8').digest('hex');
  const canonical = (v) => String(v || '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  function versionLabel(text) {
    const m = /<version>\s*([^<]*?)\s*<\/version>/.exec(text || '');
    return m ? m[1] : 'text-' + sha('sha1', canonical(text)).slice(0, 12);
  }
  const identity = (text) => versionLabel(text) + '~' + sha('sha1', canonical(text)).slice(0, 8);
  const versions = JSON.parse(fs.readFileSync(path.join(DATA, 'client/versions.json'), 'utf8'));
  const aliases = JSON.parse(fs.readFileSync(path.join(DATA, 'models-index.json'), 'utf8')).aliases;
  const snapshots = new Map();
  function clientFiles(ident) {      // ClientSnapshot.load + merge (the first source of a path wins); null when not kept
    if (snapshots.has(ident)) return snapshots.get(ident);
    const file = path.join(DATA, 'client', ident.replace(/[^-.~A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '.txt.gz');
    let files = null;
    if (fs.existsSync(file)) {
      files = new Map();
      for (const line of zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n')) {
        if (!line || line[0] === '#' || line[0] === '@') continue;
        const [name, crc, size] = line.split('\t');
        if (!files.has(name)) files.set(name, [crc, +size]);
      }
    }
    snapshots.set(ident, files);
    return files;
  }
  const exists = (key) => fs.existsSync(path.join(MODELS, key + '.js'));
  function contentKey(resource, files) {
    if (!files) return null;
    const havok = resource.replace(/\.[^.]*$/, '') + '.havok', entry = files.get(havok);
    return entry ? sha('sha256', 'model-file 1\n' + havok + '\n' + ('00000000' + entry[0]).slice(-8) + '\n' + entry[1]) : null;
  }
  function modelRef(resource, version) {
    const legacy = sha('sha256', canonical(version) + '\n' + resource), running = clientFiles(versions.current);
    if (identity(version) !== versions.current) {
      if (exists(legacy)) return legacy;
      const content = contentKey(resource, clientFiles(identity(version)));
      if (content) {
        if (exists(content)) return content;
        if (aliases[content] && exists(aliases[content])) return aliases[content];
        if (content === contentKey(resource, running)) return content;
      }
      return legacy;
    }
    const content = contentKey(resource, running);
    if (!content) return aliases[legacy] && !exists(legacy) && exists(aliases[legacy]) ? aliases[legacy] : legacy;
    if (exists(content)) return content;
    return aliases[content] && exists(aliases[content]) ? aliases[content] : content;
  }
  const documents = new Map();
  function modelDocument(key) {
    if (documents.has(key)) { const d = documents.get(key); documents.delete(key); documents.set(key, d); return d; }
    const file = path.join(MODELS, key + '.js');
    if (!fs.existsSync(file)) throw new Error('Collision model not found in client');
    const doc = dataFile(file);
    documents.set(key, doc);
    if (documents.size > 400) documents.delete(documents.keys().next().value);
    return doc;
  }
  return (modelsMade = { modelRef, modelDocument });
}
module.exports = { CFG, battles, dataFile, differences, models };
