// Hits' battle built by the page from its replay alone (BACKLOG 131 part F1, 17.12.2026): every stored battle's .wotreplay
// through web/battle/build.js (records -> aim circles -> scenes -> assembly) with no live record, then read by the page's
// own functions (local-data.js expandBattle and sceneHit, shot-context.js resolve, shot-shell.js recorded) as Hits reads
// it. Read only. The number: battles that open without an exception, and hits whose target, shooter, shells, scene and
// verdict input are complete.
// The client's code: part E (web/battle/vehicles.js BattleVehicles.load) over the game folder's node reader (reader.cjs),
// as web/battle/build-page.js gives it in the page; a shooter it refuses is counted by its reason.
//   node tests/parity/build.cjs [battles] [--show N] [--names]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const S = require('./stores.cjs');
const WEB = path.join(__dirname, '../../web');
const B = require('../../web/battle/build.js');
const AO = require('../../web/battle/aim-other.js');
const args = process.argv.slice(2), at = args.indexOf('--show');
const show = at >= 0 ? +args[at + 1] : 5, limit = +args.find((a, i) => /^\d+$/.test(a) && (at < 0 || i !== at + 1)) || 0;
const withNames = args.includes('--names'), NM = withNames ? require('../../web/battle/names.js') : null;

// the page's readers, as the page loads them
const sb = { console };
sb.window = sb; sb.globalThis = sb; sb.self = sb;
vm.createContext(sb);
['ballistics.js', 'shot-context.js', 'shot-shell.js', 'local-data.js'].forEach((f) => {
  vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), sb, { filename: f });
});
const D = sb.ArmorInspectorData, Shell = sb.BullbaShotShell, Ctx = sb.ArmorShotContext;

const PLAYBACK = path.join(S.CFG, 'data/playback');
const defsAll = fs.readdirSync(PLAYBACK).filter((f) => /^defs-.*\.js$/.test(f))
  .map((f) => ({ name: f.slice(0, -3), value: S.dataFile(path.join(PLAYBACK, f)) }));
// part E over the game folder's node reader, as web/battle/build-page.js hands it to the build in the page
const V = require('../../web/battle/vehicles.js');
const reader = require('./reader.cjs')();
let gameVersion = null;

const total = { battles: 0, built: 0, opened: 0, hits: 0, target: 0, shooter: 0, shells: 0, scene: 0, geometry: 0, verdict: 0, complete: 0, named: 0, ms: 0, rosterNamed: 0, rosterNotInClient: 0, roster: 0 };
const failures = [], lacks = {}, refusals = {};
(async function main() {
  for (const b of S.battles(limit)) {
    total.battles++;
    let built;
    const store = b.store(), head = store.records.find((r) => r.type === 'battle') || {};
    const info = path.join(PLAYBACK, b.id + '.js'), named = fs.existsSync(info) ? S.dataFile(info).defs : null;
    const defs = named ? defsAll.filter((d) => d.name === named) : defsAll;
    if (gameVersion === null) gameVersion = await reader.text('version.xml');
    const started = Date.now();
    try {
      built = (await B.build({ kind: 'wotreplay', bytes: new Uint8Array(fs.readFileSync(b.replay)) }, {
        id: b.id, defs, clientVersion: gameVersion, recorderVersion: 'page', names: NM ? NM.names() : null,
        vehicles: (compacts, about) => V.load(reader, compacts, { client: gameVersion || about.clientVersion, battle: b.id }) })).battle;
      total.built++; total.ms += Date.now() - started;
    } catch (e) { failures.push(b.id + ' build: ' + (e && e.stack || e)); continue; }
    try {
      const battle = D.expandBattle(JSON.parse(JSON.stringify(built)));
      (battle.roster || []).forEach((r) => { total.roster++; if (r.name) total.rosterNamed++; else if (NM && !NM.table.types[r.type]) total.rosterNotInClient++; });
      for (const hit of battle.hits) {
        total.hits++;
        const pick = D.sceneHit(hit, 'replay', battle), shown = pick.hit, t = shown.target || {};
        const parts = Array.isArray(t.parts) ? t.parts : [];
        const ok = {
          scene: pick.shown === 'replay',
          target: !!(t.name && t.level > 0 && t['class'] && parts.length),
          shooter: !!(shown.attacker && shown.attacker.type && shown.shooterFrom === 'replay'),
          shells: !!Shell.recorded(shown, battle).shell,
        };
        Ctx.resolve(shown, battle.shotEvents || [], battle);
        // what the verdict is computed from: every main part's model, pose and armour, a resolved point, the shell
        const geometry = ok.scene && [0, 1, 2, 3].every((id) => parts.some((p) => p.id === id && p.modelKey && p.transform && p.armor && Object.keys(p.armor).length))
          && (shown.points || []).some((p) => p.status === 'resolved' && p.position);
        if (geometry) total.geometry++;
        ok.verdict = geometry && ok.shells;
        Object.keys(ok).forEach((k) => { if (ok[k]) total[k]++; else lacks[k] = (lacks[k] || 0) + 1; });
        if (t.name) total.named++;
        // a shooter the vehicles' data refused: its reason, the hit kept (shellStatus says why)
        if (!ok.shooter) { const why = String(shown.shellStatus || 'no reason given').replace(/: .*$/, (m) => m.length > 70 ? m.slice(0, 70) + '...' : m); refusals[why] = (refusals[why] || 0) + 1; }
        if (Object.values(ok).every(Boolean)) total.complete++;
      }
      total.opened++;
    } catch (e) { failures.push(b.id + ' read: ' + (e && e.stack || e)); }
  }
  failures.slice(0, show).forEach((f) => console.log(f));
  console.log(JSON.stringify(total));
  console.log('shooter refused, by reason:'); Object.keys(refusals).sort((a, c) => refusals[c] - refusals[a]).forEach((k) => console.log('  ' + refusals[k] + '  ' + k));
  console.log('one battle built in node with the real reader: ' + (total.ms / Math.max(1, total.built) / 1000).toFixed(1) + ' s on average');
  console.log('BATTLES BUILT FROM THE REPLAY ALONE: ' + total.built + ' of ' + total.battles + ', opened by the page\'s readers: ' + total.opened +
    ' | hits complete (target, shooter, shells, scene, verdict input): ' + total.complete + ' of ' + total.hits + ' | target named ' + total.named +
    ' | scene ' + total.scene + ', target ' + total.target + ', shooter ' + total.shooter + ', shells ' + total.shells + ', geometry (parts, poses, armour, a resolved point) ' + total.geometry + ', verdict input ' + total.verdict +
    ' | roster rows named ' + total.rosterNamed + ' of ' + total.roster + ' (unnamed: ' + total.rosterNotInClient + ' of a type the client\'s own list lacks - event vehicles)');
}());
