"""Write web/battle/names.js: the client's names the replay's records carry (BACKLOG 131, 17.12.2026), so the page that
builds a battle from its replay (web/battle/build.js) names what the mod's replay_records.ClientNames names in the game.

What it holds, each read by the client's own code on the offline stand (tests/fixtures-local/ttx-offline: the client's
items package under its python27.dll, read-only on the game folder), the same way ClientNames / crit_log.CritLog read it:
- constants: ATTACK_REASONS, DAMAGE_INFO_CODES, FIRE_NOTIFICATION_CODES (as text, by index), the single-bit
  VEHICLE_HIT_FLAGS names (CritLog.install's rule), ATTACK_REASON_INDICES['ramming'], AMMOBAY_DESTRUCTION_MODE.
  POWDER_BURN_OFF, BattleFeedbackCommon.BATTLE_EVENT_TYPE CRIT / RECEIVED_CRIT;
- the device and crew type names (items.vehicles VEHICLE_DEVICE_TYPE_NAMES, VEHICLE_TANKMAN_TYPE_NAMES) and the common
  config's extra index -> type maps (CritLog.extra_type), for the crit mask and the extras;
- the common extras (index -> name, type); a chassis's own extras (wheels, a second track pair) are left out: they follow
  the extension packages' extras, which the stand does not load, so their indexes here are not the game's;
- every vehicle type: its nation and type id, shortUserString, level, class tag, hasSiegeMode, and the mechanics (telemetry.mechanic_names) of the type and of each gun it can mount (by the gun's id,
  as a compact descriptor names it).
Run after a client update (any Python 3; the stand and work/game-python27/stdlib.zip must be there):
    python tools/build_battle_names.py
Writes web/battle/names.js; prints the counts.
"""
import io
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET = os.path.join(ROOT, 'web', 'battle', 'names.js')
RUN27 = os.path.join(ROOT, 'tests', 'py27', 'run27.py')

INNER = r'''
import sys, os, json, imp, traceback
REPO = os.environ.get('BULLBA_REPO')
STAND = os.path.join(REPO, 'tests', 'fixtures-local', 'ttx-offline')
RESULT = os.environ.get('BULLBA_PY27_RESULT')
OUT = sys.argv[1]
def finish(code, text):
    open(RESULT, 'wb').write(('exit %d\n%s\n' % (code, text)).encode('utf-8'))
try:
    sys.path.insert(0, os.path.join(REPO, 'mod'))
    stand = sys.modules['ttx_stand'] = imp.new_module('ttx_stand')
    execfile(os.path.join(STAND, 'boot27.py'), stand.__dict__)
    stand.__dict__['boot']()
    import constants, zipfile, glob
    # the game's extension packages inject their own constants (an event's attack reasons and damage codes, by the
    # client's ConstInjector) when they load: their <name>_common.<name>_constants is imported as the client does
    game = stand.__dict__.get('GAME', 'C:/Games/World_of_Tanks_NA')
    extensions, waiting = [], []
    for pkg in sorted(glob.glob(game + '/res/packages/*.pkg')):
        try: listed = zipfile.ZipFile(pkg).namelist()
        except Exception: continue
        for entry in listed:
            parts = entry.split('/')
            if len(parts) == 5 and parts[1:3] == ['scripts', 'common'] and parts[3] == parts[0] + '_common' and parts[4] == parts[0] + '_constants.pyc':
                sys.path.append(pkg.replace('\\', '/') + '/' + parts[0] + '/scripts/common')
                waiting.append(parts[0])
    errors = {}
    while waiting:   # an extension may import another's constants: again until nothing more loads
        left = []
        for name in waiting:
            try: __import__(name + '_common.' + name + '_constants'); extensions.append(name)
            except Exception as error: left.append(name); errors[name] = str(error)
        if len(left) == len(waiting): break
        waiting = left
    extensions += ['%s (not loaded: %s)' % (name, errors[name]) for name in waiting]
    from items import vehicles
    from local_armor_inspector.replay_records import ClientNames
    from local_armor_inspector.crit_log import CritLog, extra_name
    from local_armor_inspector.telemetry import mechanic_names, GUN_TAG_MECHANICS, TYPE_FLAG_MECHANICS, COMPANION_MECHANICS
    names = ClientNames()
    log = names.log
    out = {'client': open(os.path.join(stand.__dict__.get('GAME', 'C:/Games/World_of_Tanks_NA'), 'version.xml')).read()}
    out['tables'] = {}
    for table in ('ATTACK_REASONS', 'DAMAGE_INFO_CODES', 'FIRE_NOTIFICATION_CODES'):
        out['tables'][table] = [str(x) for x in getattr(constants, table)]
    out['hitFlags'] = [[n, b] for n, b in names.flag_bits]
    out['ramReason'] = names.ram_reason
    out['critEvents'] = list(names.crit_events)
    out['burnOff'] = int(constants.AMMOBAY_DESTRUCTION_MODE.POWDER_BURN_OFF)
    out['deviceTypes'] = [str(x) for x in vehicles.VEHICLE_DEVICE_TYPE_NAMES]
    out['tankmanTypes'] = [str(x) for x in vehicles.VEHICLE_TANKMAN_TYPE_NAMES]
    try:
        from gui.shared.crits_mask_parser import critsParserGenerator
        out['critMaskFrom'] = 'crits_mask_parser'
        # the parser's answer for each single bit, to check the arithmetic the page uses against it
        out['critMaskBits'] = dict((str(1 << i), [[str(s), str(n)] for s, n in critsParserGenerator(1 << i)]) for i in range(32) if i != 8)
    except Exception:
        out['critMaskFrom'] = 'arithmetic'
    config = vehicles.g_cache.commonConfig
    out['deviceExtras'] = dict((str(k), int(v)) for k, v in dict(config['deviceExtraIndexToTypeIndex']).items())
    out['tankmanExtras'] = dict((str(k), int(v)) for k, v in dict(config['tankmanExtraIndexToTypeIndex']).items())
    def extras_of(vt):
        rows = []
        for i in range(len(getattr(vt, 'extras', None) or vt.type.extras)):
            n = extra_name(vt, i)
            rows.append([n, log.extra_type(i, n) if n else None])
        return rows
    common, types, failed = None, {}, []
    import nations
    for nation_id in range(len(nations.NAMES)):
        try: listed = vehicles.g_list.getList(nation_id)
        except Exception: continue
        for type_id in sorted(listed):
            name = listed[type_id].name
            try: vt = vehicles.g_cache.vehicle(nation_id, type_id)
            except Exception as error:
                failed.append('%s: %s' % (name, error)); continue
            # the extras a descriptor carries (crit_log.extra_name reads descr.extras first: a wheeled or double-track
            # chassis adds its own), from the stock descriptor; the type's list when it has none
            try: stock = vehicles.VehicleDescr(typeID=(nation_id, type_id))
            except Exception as error:
                stock = None; failed.append('%s stock descriptor: %s' % (name, error))
            extras = extras_of(stock if stock is not None and getattr(stock, 'extras', None) is not None else vt)
            if common is None: common = extras
            row = {'n': nation_id, 't': type_id, 'short': vt.shortUserString,
                   'siege': bool(getattr(vt, 'hasSiegeMode', False)), 'level': int(vt.level)}
            kind = [c for c in ('lightTank', 'mediumTank', 'heavyTank', 'AT-SPG', 'SPG') if c in vt.tags]
            if kind: row['class'] = kind[0]
            # a chassis's own extras (wheels, a second track pair) follow the extension packages' extras, which this stand
            # does not load: their indexes here are not the game's, so they are not written (the page leaves them unnamed)
            mech = set(str(k) for k in (getattr(vt, 'mechanicsParams', None) or {}))
            for flag, mname in TYPE_FLAG_MECHANICS:
                if getattr(vt, flag, False): mech.add(mname)
            guns = {}
            def gun_mechanics(gun):
                g = set(str(k) for k in (getattr(gun, 'mechanicsParams', None) or {}))
                g.update(tag for tag in GUN_TAG_MECHANICS if tag in gun.tags)
                return g
            # the main gun by its id (the compact descriptor names it); every other installation's guns are the type's
            # (the descriptor merges every installation's mechanics: telemetry.mechanics_params)
            for slot, turrets in enumerate(vt.turrets):
                for turret in turrets:
                    for gun in turret.guns:
                        if slot == 0: guns[str(gun.id[1])] = gun_mechanics(gun)
                        else: mech.update(gun_mechanics(gun))
            def companions(s):
                for m in tuple(s): s.update(COMPANION_MECHANICS.get(m, ()))
                return sorted(s)
            # what the stock descriptor carries beyond its main gun (a support weapon's own installation, merged by
            # VehicleDescriptor.__updateAttributes) is the type's too
            if stock is not None: mech.update(mechanic_names(stock) - gun_mechanics(stock.gun))
            if mech: row['mech'] = companions(set(mech))
            gm = dict((k, companions(v | mech)) for k, v in guns.items() if v)
            if gm: row['gunMech'] = gm
            types[name] = row
    out['extras'] = common
    out['types'] = types
    out['failed'] = failed
    out['extensions'] = extensions
    json.dump(out, open(OUT, 'wb'))
    finish(0, '%d types, %d failed, extensions: %s' % (len(types), len(failed), ', '.join(extensions)))
except Exception:
    finish(1, traceback.format_exc())
'''


def compact(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(',', ':'))


def main():
    folder = tempfile.mkdtemp(prefix='bullba-names-')
    inner, out = os.path.join(folder, 'names27.py'), os.path.join(folder, 'names.json')
    with io.open(inner, 'w', encoding='utf-8') as stream:
        stream.write(INNER)
    env = dict(os.environ, BULLBA_PY27_TIMEOUT=os.environ.get('BULLBA_PY27_TIMEOUT', '900'))
    code = subprocess.call([sys.executable, RUN27, inner, out], env=env, cwd=ROOT)
    if code or not os.path.isfile(out):
        raise SystemExit('Reading the client on the stand failed (exit %s)' % code)
    with io.open(out, encoding='utf-8') as stream:
        table = json.load(stream)
    version = table.pop('client')
    failed = table.pop('failed')
    extensions = table.pop('extensions', [])
    label = version.split('<version>')[1].split('</version>')[0].strip() if '<version>' in version else version.strip()
    lines = ['// Generated by tools/build_battle_names.py from the client ' + label + ' (its own code on the offline stand).',
             '// The client\'s names a replay\'s records carry (replay_records.ClientNames): read by web/battle/names.js below.',
             'var BULLBA_BATTLE_NAMES = {', '"client":' + compact(label) + ',']
    keys = [k for k in sorted(table) if k != 'types']
    for k in keys:
        lines.append(compact(k) + ':' + compact(table[k]) + ',')
    lines.append('"types":{')
    rows = table['types']
    lines.append(',\n'.join(compact(k) + ':' + compact(rows[k]) for k in sorted(rows)))
    lines.append('}};')
    with io.open(TARGET, 'r', encoding='utf-8') as stream:
        old = stream.read()
    head, mark, tail = old.partition('// ---- generated table ----')
    if not mark:
        raise SystemExit('web/battle/names.js has no "// ---- generated table ----" line: not overwriting it')
    end = tail.find('// ---- end of the generated table ----')
    if end < 0:
        raise SystemExit('web/battle/names.js has no end line of the generated table: not overwriting it')
    text = head + mark + '\n' + '\n'.join(lines) + '\n' + tail[end:]
    with io.open(TARGET, 'w', encoding='utf-8', newline='\n') as stream:
        stream.write(text)
    print('web/battle/names.js: %d vehicle types, %d not read (%s), crit mask by %s, extension constants: %s' % (
        len(rows), len(failed), '; '.join(failed[:5]), table.get('critMaskFrom'), ', '.join(extensions) or 'none'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
