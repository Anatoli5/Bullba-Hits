# -*- coding: utf-8 -*-
"""The shooter of every hit from the replay against the recorder's, on the offline stand of the client's own items.vehicles
(BACKLOG 138, 03.12.2026; outputs/replay-only-source-2026-12-03.md). The user: the game's replay is the one source of every
battle, the in-battle recorder is kept to compare with it - this is that comparison.

    python tests/py27/run27.py tests/py27/replay_shooter_compare.py [OUT.json] [--all]

  1  his battle f-25fbaaf384453309 (Westfield, 02.12, no live record; tests/fixtures-local/replay-heatmap-2026-12-02):
     every one of its 26 hits gets its shooter block, shells and motion from the replay (exporter.replay_shooters with the
     client's own VehicleDescr); written beside the fixture as battle-from-replay.json (the page test's input,
     tests/test_replay_only_source.cjs): battle-with-shells.json with each hit's replay-made fields.
  2  his battle 2307645028963508263-7fa1000c29a7 (02.12 22:21, BZ-79, a live record and its replay, in the game folder):
     each hit's shooter block, shells and motion built from the replay against the recorder's of the same hit - every
     field that differs, by how much. A shell list or a block field the recorder had that the replay's lacks fails.
  3  --all: every battle of the game folder with stored replay records, built with its live record: how many hits get
     their shooter from the replay, keep the recorder's (and why), or have none - the count of hits whose shown shooter
     is the recorder's.
Verdict through BULLBA_PY27_RESULT (see run27.py). No stand, no client, no game folder: SKIP.
"""
import imp, json, math, os, re, shutil, sys, tempfile, traceback
REPO = os.environ.get('BULLBA_REPO') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GAME = os.environ.get('BULLBA_GAME', 'C:/Games/World_of_Tanks_NA')
CFG = os.path.join(GAME, 'mods', 'configs', 'local.armor_inspector')
STAND = os.path.join(REPO, 'tests', 'fixtures-local', 'ttx-offline')
HEATMAP = os.path.join(REPO, 'tests', 'fixtures-local', 'replay-heatmap-2026-12-02')
LIVE_BATTLE = '2307645028963508263-7fa1000c29a7'
RESULT = os.environ.get('BULLBA_PY27_RESULT')
report, failures = [], []
# Fields of the shooter block that are the battle's or the shot's own, compared apart (motion) or not the replay's to give.
BLOCK_APART = ('motion', 'siegeStateAtImpact', 'gunStateAtImpact', 'absent')


def finish(lines, code):
    text = 'exit %d\n%s\n' % (code, '\n'.join(lines))
    if RESULT:
        with open(RESULT, 'wb') as stream: stream.write(text)
    else:
        sys.stdout.write(text)


def check(ok, name, detail=''):
    report.append(('ok   ' if ok else 'FAIL ') + name + (' (%s)' % (detail,) if detail != '' and not ok else ''))
    if not ok: failures.append(name)


def leaves(value, path=''):
    """{path: leaf} of a JSON value."""
    out = {}
    if isinstance(value, dict):
        for k, v in value.items(): out.update(leaves(v, path + '.' + str(k) if path else str(k)))
    elif isinstance(value, list):
        for i, v in enumerate(value): out.update(leaves(v, '%s[%d]' % (path, i)))
    else:
        out[path] = value
    return out


def number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def diff(live, replay):
    """{path: 'live only' | 'replay only' | ('differ', |a - b| or None)} of two JSON values, leaf by leaf."""
    a, b = leaves(live), leaves(replay)
    out = {}
    for k in set(a) | set(b):
        if k not in b: out[k] = 'live only'
        elif k not in a: out[k] = 'replay only'
        elif b[k] is not None and not isinstance(b[k], (bool, int, float, str, unicode)):
            out[k] = 'stand'
        elif a[k] != b[k]:
            if number(a[k]) and number(b[k]):
                if abs(a[k] - b[k]) <= 1e-9 * max(1.0, abs(a[k])): continue
                out[k] = ('differ', abs(a[k] - b[k]))
            else:
                out[k] = ('differ', None)
    return out


def motion_at(m, t):
    """The page's motionAt (web/shot-context.js): [x, y, z, hullYaw, turretYaw, gunPitch] at t, or None."""
    if not isinstance(m, dict) or not m.get('samples'): return None
    f = dict((k, i) for i, k in enumerate(m['fields']))
    s = sorted([r for r in m['samples'] if r], key=lambda r: r[f['gameTime']])
    lo = hi = None
    for r in s:
        if r[f['gameTime']] <= t: lo = r
        if r[f['gameTime']] >= t:
            hi = r
            break
    lo, hi = lo or hi, hi or lo
    if lo is None or min(abs(lo[f['gameTime']] - t), abs(hi[f['gameTime']] - t)) > 0.5: return None
    span = hi[f['gameTime']] - lo[f['gameTime']]
    k = (t - lo[f['gameTime']]) / span if span > 1e-9 else 0.0
    lin = lambda key: lo[f[key]] + (hi[f[key]] - lo[f[key]]) * k
    ang = lambda key: lo[f[key]] + math.atan2(math.sin(hi[f[key]] - lo[f[key]]), math.cos(hi[f[key]] - lo[f[key]])) * k
    return [lin('x'), lin('y'), lin('z'), ang('hullYaw'), ang('turretYaw'), lin('gunPitch')]


def wrap(a):
    return math.atan2(math.sin(a), math.cos(a))


def exporter_in(folder):
    from local_armor_inspector import exporter as ex
    return ex.Exporter(folder, folder, 'version\n', os.path.join(folder, 'unused.wotmod'))


def stored(path):
    from local_armor_inspector.replay_run import unpack_store
    with open(path, 'rb') as stream: return unpack_store(stream.read())


def his_replay_only(tmp):
    """Case 1."""
    records, _, _, scenes = stored(os.path.join(HEATMAP, 'f-25fbaaf384453309.records.z'))
    battle, rep = exporter_in(tmp).replay_assemble('f-25fbaaf384453309', records, None, None, None, scenes)[:2]
    hits = battle['hits']
    made = [h for h in hits if h.get('shooterFrom') == 'replay']
    check(len(hits) == 26 and len(made) == 26, 'his replay-only battle: 26 of 26 hits with their shooter from the replay',
          '%d of %d; %s' % (len(made), len(hits), rep.get('shells')))
    check(all(h['attacker'].get('gunDispersion') > 0 and h['attacker'].get('aim') for h in made),
          'his replay-only battle: every shooter has his gun dispersion and aim block (the shot view\'s circle)')
    check(all(h.get('shellCandidates') for h in made), 'his replay-only battle: every hit has its shell by effects index',
          sorted(set(h.get('shellStatus') for h in hits)))
    report.append('     his replay-only battle: %d with motion, target identity on %s scenes'
                  % (len([h for h in made if h['attacker'].get('motion')]), rep.get('targetIdentity')))
    source = os.path.join(HEATMAP, 'battle-with-shells.json')
    if os.path.isfile(source):
        with open(source, 'rb') as stream: page = json.loads(stream.read().decode('utf-8'))
        by_id = dict((h['id'], h) for h in hits)
        for hit in page['hits']:
            built = by_id.get(hit['id'])
            if built is None: continue
            for key in ('attacker', 'availableShells', 'shellCandidates', 'shellStatus', 'shellsFrom', 'shooterFrom'):
                if key in built: hit[key] = built[key]
            scene, mine = hit.get('replayScene') or {}, built.get('replayScene') or {}
            if scene.get('target') and mine.get('target'):
                for key in ('name', 'level', 'class', 'role', 'nation', 'groupTags'):
                    if key in mine['target']: scene['target'][key] = mine['target'][key]
        # The stand has no native hit tester: a part's model resource is a stand-in object there (in the game the client's
        # bspModelName, read by the one function the recorder uses, exporter.part_resource) - written as null.
        odd = sorted(set(re.sub(r'\[\d+\]', '[]', k) for k, v in leaves(page).items()
                         if v is not None and not isinstance(v, (bool, int, float, str, unicode))))
        report.append('     stand-in values written as null: %s' % odd)
        with open(os.path.join(HEATMAP, 'battle-from-replay.json'), 'wb') as stream:
            stream.write(json.dumps(page, sort_keys=True, default=lambda value: None).encode('utf-8'))
        report.append('     wrote %s' % os.path.join(HEATMAP, 'battle-from-replay.json'))


def compare_live(tmp, name, out, extra=None):
    """Case 2: (rows, summary) of one battle with a live record."""
    from local_armor_inspector.exporter import read_battle
    records, _, _, scenes = stored(os.path.join(CFG, 'replay', name + '.records.z'))
    # FILE ({'listed': {vehicle id: base64}, 'modifiers': descr}, read from the battle's .wotreplay with tools/replay_decode.py):
    # the replay's arena list descriptors (AvatarVehiclesInfo compDescr) and the battle's modifiers (arenaExtraData) put on the
    # stored records, as replay_records.Converter keeps them since 03.12.2026 - records stored before carry neither.
    if extra:
        with open(extra, 'rb') as stream: table = json.loads(stream.read().decode('utf-8'))
        for record in records:
            if record.get('type') == 'roster':
                for row in record.get('vehicles') or ():
                    if str(row.get('id')) in table['listed']: row['compactDescriptor'] = str(table['listed'][str(row.get('id'))])
            elif record.get('type') == 'battle':
                record.setdefault('mode', {})['battleModifiersDescr'] = table.get('modifiers') or []
        report.append("     %s: the replay's arena list descriptors (%d vehicles) and modifiers (%d) put on its stored records"
                      % (name, len(table['listed']), len(table.get('modifiers') or ())))
    live = read_battle(os.path.join(CFG, 'battles', name + '.jsonl'))
    by_live = dict((h.get('id'), h) for h in live.get('hits') or ())
    battle, rep = exporter_in(tmp).replay_assemble(name, records, live, None, None, scenes)[:2]
    rows, fields, shells, motion = [], {}, {'available':0, 'candidates':0, 'hits':0}, []
    for hit in battle['hits']:
        mine = by_live.get(hit.get('id'))
        if mine is None or not isinstance(mine.get('attacker'), dict): continue
        row = {'id':hit['id'], 'attackerId':hit.get('attackerId'), 'shooterFrom':hit.get('shooterFrom'),
               'liveDescriptor':mine['attacker'].get('compactDescriptor'),
               'replayDescriptor':(hit.get('attacker') or {}).get('compactDescriptor')}
        if hit.get('shooterFrom') != 'replay':
            row['why'] = hit.get('shooterWhy')
            rows.append(row)
            continue
        a = dict((k, v) for k, v in mine['attacker'].items() if k not in BLOCK_APART)
        b = dict((k, v) for k, v in hit['attacker'].items() if k not in BLOCK_APART)
        d = diff(a, b)
        # armorSource names who read the armour: the same table either way
        d = dict((k, v) for k, v in d.items() if not k.endswith('.armorSource'))
        row['block'] = dict((k, v if isinstance(v, str) else ['differ', v[1]]) for k, v in d.items())
        for k, v in d.items():
            key = k.split('[')[0] if k.startswith('parts') else k
            entry = fields.setdefault(key, {'hits':0, 'max':0.0, 'kind':v if isinstance(v, str) else 'differ'})
            entry['hits'] += 1
            if not isinstance(v, str) and v[1] is not None: entry['max'] = max(entry['max'], v[1])
        shells['hits'] += 1
        da, dc = diff(mine.get('availableShells'), hit.get('availableShells')), diff(mine.get('shellCandidates'), hit.get('shellCandidates'))
        if da: shells['available'] += 1
        if dc: shells['candidates'] += 1
        if da or dc:
            row['shells'] = {'available':sorted(da), 'candidates':sorted(dc)}
            la, ra = leaves(mine.get('availableShells')), leaves(hit.get('availableShells'))
            row['shellValues'] = dict((k, [la.get(k), ra.get(k)]) for k in sorted(da)[:12])
        if mine['attacker'].get('motion') and hit['attacker'].get('motion'):
            fly = hit.get('rangeAtImpact') / hit.get('shellVelocity') if hit.get('rangeAtImpact') and hit.get('shellVelocity') else 0.0
            t = float(hit['gameTime']) - fly
            p, q = motion_at(mine['attacker']['motion'], t), motion_at(hit['attacker']['motion'], t)
            if p and q:
                m = {'place':math.sqrt(sum((p[i] - q[i]) ** 2 for i in range(3))), 'hullYaw':abs(wrap(p[3] - q[3])),
                     'turretYaw':abs(wrap(p[4] - q[4])), 'gunPitch':abs(p[5] - q[5])}
                row['motion'] = m
                motion.append(m)
        rows.append(row)
    summary = {'battle':name, 'hits':len(battle['hits']), 'compared':shells['hits'], 'fields':fields,
               'shellsDiffer':shells, 'report':rep.get('shells')}
    if motion:
        def median(values):
            values = sorted(values)
            return values[len(values) // 2]
        summary['motion'] = dict((k, {'median':median([m[k] for m in motion]), 'max':max(m[k] for m in motion), 'n':len(motion)})
                                 for k in ('place', 'hullYaw', 'turretYaw', 'gunPitch'))
    out.setdefault('live', {})[name] = {'summary':summary, 'rows':rows}
    return summary


def all_battles(tmp, out):
    """Case 3."""
    from local_armor_inspector.exporter import read_battle
    folder = os.path.join(CFG, 'replay')
    totals = {'battles':0, 'failed':0, 'hits':0, 'replay':0, 'live':{}, 'without':{}, 'liveRecordHits':0}
    for entry in sorted(os.listdir(folder)):
        if not entry.endswith('.records.z'): continue
        name = entry[:-len('.records.z')]
        try:
            records, _, _, scenes = stored(os.path.join(folder, entry))
            raw = os.path.join(CFG, 'battles', name + '.jsonl')
            live = read_battle(raw) if os.path.isfile(raw) else None
            battle, rep = exporter_in(tmp).replay_assemble(name, records, live, None, None, scenes)[:2]
        except Exception as error:
            totals['failed'] += 1
            totals.setdefault('failures', []).append('%s: %s' % (name, str(error) or type(error).__name__))
            continue
        totals['battles'] += 1
        hits = battle.get('hits') or []
        totals['hits'] += len(hits)
        made = rep.get('shells') or {}
        totals['replay'] += made.get('made', 0)
        totals['liveRecordHits'] += len([h for h in hits if h.get('source') == 'live'])
        for kind in ('live', 'without'):
            for reason, n in (made.get(kind) or {}).items(): totals[kind][reason] = totals[kind].get(reason, 0) + n
    out['all'] = totals
    return totals


def main():
    if not os.path.isfile(os.path.join(STAND, 'boot27.py')) or not os.path.isdir(os.path.join(GAME, 'res', 'packages')):
        return finish(['SKIP: no offline stand (%s) or no client (%s)' % (STAND, GAME)], 77)
    try:
        saved = sys.stdout, sys.stderr
        stand = sys.modules['ttx_stand'] = imp.new_module('ttx_stand')
        execfile(os.path.join(STAND, 'boot27.py'), stand.__dict__)
        stand.__dict__['boot']()
        sys.stdout, sys.stderr = saved
    except Exception:
        return finish(['SKIP: the stand did not boot on this client:\n' + traceback.format_exc()], 77)
    sys.path.insert(0, os.path.join(REPO, 'mod'))
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    target = args[0] if args else None
    out = {}
    tmp = tempfile.mkdtemp()
    try:
        if os.path.isfile(os.path.join(HEATMAP, 'f-25fbaaf384453309.records.z')): his_replay_only(tmp)
        else: report.append('SKIP his replay-only battle: fixture absent')
        # --case=NAME=FILE (repeated): the battles compared with their live record; his 22:21 battle when none is named
        cases = [a.split('=', 2)[1:] for a in sys.argv if a.startswith('--case=')] or [[LIVE_BATTLE, None]]
        for name, extra in cases:
            if not os.path.isfile(os.path.join(CFG, 'replay', name + '.records.z')):
                report.append('SKIP the battle with a live record: %s absent' % name)
                continue
            s = compare_live(tmp, name, out, extra)
            report.append("     %s: %d hits, %d compared with the recorder's block; %s" % (s['battle'], s['hits'], s['compared'], s['report']))
            for k, v in sorted(s['fields'].items()):
                report.append('       field %s: %s on %d hit(s), largest difference %s' % (k, v['kind'], v['hits'], v['max']))
            report.append('       shells differ: available %(available)d, candidates %(candidates)d of %(hits)d' % s['shellsDiffer'])
            for k, v in sorted((s.get('motion') or {}).items()):
                report.append('       motion %s: median %.4f, max %.4f over %d' % (k, v['median'], v['max'], v['n']))
            check(s['compared'] > 0, '%s: its hits compared' % name)
            check(not [k for k, v in s['fields'].items() if v['kind'] == 'live only'],
                  "%s: no field of the recorder's block is missing from the replay's" % name,
                  sorted(k for k, v in s['fields'].items() if v['kind'] == 'live only'))
        if '--all' in sys.argv:
            t = all_battles(tmp, out)
            report.append('     all: %(battles)d battles (%(failed)d failed), %(hits)d hits, %(replay)d with their shooter from the replay' % t)
            report.append('       recorder\'s kept: %s' % json.dumps(t['live'], sort_keys=True))
            report.append('       without: %s' % json.dumps(t['without'], sort_keys=True))
    except Exception:
        report.append(traceback.format_exc())
        failures.append('exception')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if target:
        with open(target, 'wb') as stream: stream.write(json.dumps(out, sort_keys=True, indent=1).encode('utf-8'))
    return finish(report + ['%d failure(s)' % len(failures)], 1 if failures else 0)


main()
