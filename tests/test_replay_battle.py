# -*- coding: utf-8 -*-
"""A battle published from its replay (replay_battle.py, Exporter.publish_replay) against the same battle published from
its live record today (Exporter.republish_saved), on the local fixtures of the replay-records parity (10.11).

    python -m pytest tests/test_replay_battle.py -q     the checks (CPython 3)
    python tests/test_replay_battle.py --report         every difference, per battle and per published block

The names the live recorder reads from the running client come, for a replay, from replay_records.ClientNames - built
from the client's own modules, so only inside the game or on the offline stand. tests/py27/replay_battle.py runs it there
(the client's Python 2.7 with the ttx-offline stand), checks its names against the live records, and writes every answer
it gave to NAMES_TABLE (`update`); here TableNames answers the same questions from that table, so the conversion below is
the one the game would make. Without the table, the fixtures or the client the fixture checks skip; the synthetic ones
run on a clean clone.
"""
from __future__ import print_function
import collections
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'mod'))
sys.path.insert(0, HERE)
import test_replay_records as t  # noqa: E402
from local_armor_inspector import replay_records as rr  # noqa: E402
from local_armor_inspector import replay_battle as rb  # noqa: E402

NAMES_TABLE = os.path.join(ROOT, 'tests', 'fixtures-local', 'replay-battle-2026-11-11', 'names.json')
VERSION = 'version\n'
_CACHE = {}


# ---- names ----------------------------------------------------------------------------------------------------------
NAME_METHODS = ('constant', 'extra', 'hit_flags', 'crit_mask', 'ammo_bay_mode', 'short_name')


def name_key(method, args):
    return method + '|' + json.dumps(list(args))


class RecordingNames(rr.Names):
    """Another Names, every answer it gives kept: {key: answer} (tests/py27/replay_battle.py writes them)."""

    def __init__(self, inner):
        self.inner, self.answers = inner, {}
        self.crit_events, self.ram_reason = tuple(inner.crit_events), inner.ram_reason

    def vehicle(self, vehicle_id, compact):
        self.inner.vehicle(vehicle_id, compact)

    def ask(self, method, *args):
        answer = getattr(self.inner, method)(*args)
        # A set (mechanics) is kept as its sorted list: the table is JSON.
        self.answers[name_key(method, args)] = sorted(answer) if isinstance(answer, (set, frozenset)) else answer
        return answer

    def constant(self, table, index): return self.ask('constant', table, index)
    def extra(self, vehicle_id, index): return self.ask('extra', vehicle_id, index)
    def hit_flags(self, flags): return self.ask('hit_flags', flags)
    def crit_mask(self, mask): return self.ask('crit_mask', mask)
    def ammo_bay_mode(self, mode): return self.ask('ammo_bay_mode', mode)
    def short_name(self, type_name): return self.ask('short_name', type_name)
    def siege_mode(self, vehicle_id): return self.ask('siege_mode', vehicle_id)
    def mechanics(self, vehicle_id): return self.ask('mechanics', vehicle_id)

    def table(self):
        return {'critEvents':list(self.crit_events), 'ramReason':self.ram_reason,
                'answers':dict((k, self.answers[k]) for k in sorted(self.answers))}


class TableNames(rr.Names):
    """The answers ClientNames gave for one replay on the client's stand, asked again in the same order."""

    def __init__(self, table):
        self.answers = table['answers']
        self.crit_events, self.ram_reason = tuple(table['critEvents']), table['ramReason']
        self.missed = 0

    def ask(self, method, *args):
        key = name_key(method, args)
        if key not in self.answers:
            self.missed += 1
            return (None, None) if method == 'extra' else None
        answer = self.answers[key]
        return tuple(answer) if method == 'extra' else answer

    def constant(self, table, index): return self.ask('constant', table, index)
    def extra(self, vehicle_id, index): return self.ask('extra', vehicle_id, index)
    def hit_flags(self, flags): return self.ask('hit_flags', flags)
    def crit_mask(self, mask): return self.ask('crit_mask', mask)
    def ammo_bay_mode(self, mode): return self.ask('ammo_bay_mode', mode)
    def short_name(self, type_name): return self.ask('short_name', type_name)
    def siege_mode(self, vehicle_id): return self.ask('siege_mode', vehicle_id)
    def mechanics(self, vehicle_id): return self.ask('mechanics', vehicle_id)


def names_table():
    if 'table' not in _CACHE:
        _CACHE['table'] = None
        if os.path.isfile(NAMES_TABLE):
            with open(NAMES_TABLE, 'rb') as stream: _CACHE['table'] = json.loads(stream.read().decode('utf-8'))
    return _CACHE['table']


# ---- fixtures -------------------------------------------------------------------------------------------------------
FOUR = tuple((name, arena, t.REPLAYS) for name, arena in t.BATTLES)
KILL_CAM = tuple((name, arena, t.LIVE) for name, arena in t.KILL_CAM)


def replay_path(name, folder):
    return os.path.join(folder, name)


def convert(name, folder, names):
    """The replay's records with these names. The decoder's events are fed as it yields them, never kept in a list: an
    event's value may be the decoder's own object, which a later packet changes (a list of events taken first loses the
    damage-info entries - seen 11.11)."""
    d = t.defs()
    blocks, stream = t.rd.read_any(replay_path(name, folder))
    return rr.convert(t.rd.Decoder(d).decode(stream), header=blocks[0] if blocks else None,
                      vehicle_names=t._CACHE['names'], names=names)[0]


def table_names(name):
    table = names_table()
    return TableNames(table[name]) if table and name in table else None


def exporter(root):
    from local_armor_inspector.exporter import Exporter
    return Exporter(root, root, VERSION, os.path.join(root, 'unused.wotmod'))


def published(arena, records=None):
    """The battle file's value: from the live record (records None) or from the replay's records with the live one."""
    from local_armor_inspector.exporter import read_data_file
    root = tempfile.mkdtemp()
    try:
        os.makedirs(os.path.join(root, 'battles'))
        source = t.live_path(arena)
        name = os.path.basename(source)[:-6]
        shutil.copyfile(source, os.path.join(root, 'battles', name + '.jsonl'))
        e = exporter(root)
        if records is None:
            e.publishing_final = True   # a finished battle, as publish_replay publishes it
            e.republish_saved(name)
        else:
            e.publish_replay(name, records)
        return read_data_file(os.path.join(root, 'data', 'battles', name + '.js'))
    finally:
        shutil.rmtree(root, ignore_errors=True)


def battle_pair(name, arena, folder):
    key = ('pair', name)
    if key not in _CACHE:
        names = table_names(name)
        _CACHE[key] = (published(arena), published(arena, convert(name, folder, names)), names)
    return _CACHE[key]


# ---- comparison -----------------------------------------------------------------------------------------------------
HIT_TIME = ('gameTime',)
# 'replayAim': the own tracer's aim block rebuilt from the replay (BACKLOG 82) - the replay's own addition, checked by
# tests/test_replay_aim.py. 'damagedDestructibles': an explosion's map objects (28.11, BACKLOG 132), the replay's own
# addition (the live recorder never kept them), checked by tests/test_shot_objects_hits.py.
SHOT_IGNORED = ('gameTime', 'source', 'replayAim', 'damagedDestructibles')
# 'shooterFrom' / 'shooterWhy': which source the hit's shooter block came from (BACKLOG 138, exporter.replay_shooters) - the
# replay's own addition; without the client (here) every hit keeps the recorder's, said so.
HIT_IGNORED = HIT_TIME + ('crits', 'shooterFrom', 'shooterWhy')


def diff_fields(a, b, ignored=()):
    """Fields that differ: {field: 'differ' | 'live only' | 'replay only'}."""
    out = {}
    for k in set(a) | set(b):
        if k in ignored: continue
        if k not in b: out[k] = 'live only'
        elif k not in a: out[k] = 'replay only'
        elif a[k] != b[k] and not close(a[k], b[k]): out[k] = 'differ'
    return out


def close(a, b):
    """Two floats one unit in the last place apart (segmentDistance: the client's python27 and the live record give
    ...262, CPython 3 ...263 - MEASURED 10.11): equal here."""
    return (isinstance(a, float) and isinstance(b, float) and abs(a - b) <= 1e-9 * max(1.0, abs(a)))


def count(rows):
    c = collections.Counter()
    for row in rows:
        for k, v in row.items(): c[k + ': ' + v] += 1
    return dict(c)


def crit_view(item):
    """A crit tied to a hit, without its time distance (each source's own clock: equal up to the jitter of 1 ms)."""
    return dict((k, v) for k, v in item.items() if k != 'dt')


def compare(live, replay):
    """Every block of the two published files, as data."""
    out = collections.OrderedDict()
    lh = dict((h['id'], h) for h in live['hits'])
    rh = dict((h['id'], h) for h in replay['hits'])
    matched = [i for i in lh if i in rh]
    scene = [k for k in rr.HIT_ABSENT if k != 'points.resolved'] + ['points']
    out['hits'] = {'live':len(lh), 'replay':len(rh), 'matched':len(matched),
                   'replayOnly':sorted(i for i in rh if i not in lh), 'liveOnly':sorted(i for i in lh if i not in rh),
                   'sceneEqual':sum(1 for i in matched if all(lh[i].get(k) == rh[i].get(k) for k in scene)),
                   'fields':count(diff_fields(lh[i], rh[i], HIT_IGNORED) for i in matched)}
    crit_rows = []
    for i in matched:
        a, b = lh[i].get('crits'), rh[i].get('crits')
        if a is None and b is None: continue
        if a is None or b is None:
            crit_rows.append({'block': 'live only' if b is None else 'replay only'})
            continue
        row = diff_fields(a, b, ('items',))
        ai, bi = [crit_view(x) for x in a.get('items') or ()], [crit_view(x) for x in b.get('items') or ()]
        if ai != bi: row['items'] = 'differ'
        crit_rows.append(row)
    out['crits'] = {'hitsWithCrits':sum(1 for i in matched if lh[i].get('crits') or rh[i].get('crits')),
                    'equal':sum(1 for r in crit_rows if not r), 'fields':count(crit_rows),
                    'stats':diff_fields(live.get('critStats') or {}, replay.get('critStats') or {})}
    ekey = lambda e: (e.get('kind'), e.get('targetId'), e.get('attackerId'), e.get('damage'), e.get('ticks'))
    le, re_ = list(live.get('damageEvents') or ()), list(replay.get('damageEvents') or ())
    pool, pairs, lone = list(re_), [], []
    for e in le:
        same = [x for x in pool if ekey(x) == ekey(e)]
        if not same:
            lone.append(ekey(e))
            continue
        pool.remove(same[0])
        pairs.append((e, same[0]))
    out['damageEvents'] = {'live':len(le), 'replay':len(re_), 'matched':len(pairs), 'liveOnly':lone,
                           'replayOnly':[ekey(e) for e in pool],
                           'fields':count(diff_fields(a, b, ('gameTime', 'start', 'end')) for a, b in pairs),
                           'contactLiveOnly':[ekey(a) for a, b in pairs if 'contact' in a and 'contact' not in b]}
    lc, rc = live.get('damageCheck') or {}, replay.get('damageCheck') or {}
    out['damageCheck'] = {'live':dict((k, v) for k, v in lc.items() if k != 'rows'),
                          'replay':dict((k, v) for k, v in rc.items() if k != 'rows'),
                          'rows':count(diff_fields(a, b, ('since', 'at', 'gameTime', 'when', 'from', 'to')) for a, b in zip(lc.get('rows') or (), rc.get('rows') or ()))}
    ls = dict((s['id'], s) for s in live.get('shotEvents') or ())
    rs = dict((s['id'], s) for s in replay.get('shotEvents') or ())
    both = [i for i in ls if i in rs]
    out['shotEvents'] = {'live':len(ls), 'replay':len(rs), 'matched':len(both),
                         'liveOnly':count({ls[i]['event']:'live only'} for i in ls if i not in rs),
                         'replayOnly':count({rs[i]['event']:'replay only'} for i in rs if i not in ls),
                         'fields':count(diff_fields(ls[i], rs[i], SHOT_IGNORED) for i in both),
                         'order':[s['id'] for s in live.get('shotEvents') or () if s['id'] in rs]
                                 == [s['id'] for s in replay.get('shotEvents') or () if s['id'] in ls]}
    lr = dict((r['id'], r) for r in live.get('roster') or ())
    rr_ = dict((r['id'], r) for r in replay.get('roster') or ())
    out['roster'] = {'live':len(lr), 'replay':len(rr_), 'matched':len([i for i in lr if i in rr_]),
                     'fields':count(diff_fields(lr[i], rr_[i]) for i in lr if i in rr_),
                     'maxHealth':[(i, lr[i].get('maxHealth'), rr_[i].get('maxHealth'), lr[i].get('maxHealthFrom'))
                                  for i in lr if i in rr_ and lr[i].get('maxHealth') != rr_[i].get('maxHealth')]}
    out['header'] = diff_fields(dict((k, v) for k, v in live.items() if k not in ('hits', 'shotEvents', 'roster', 'damageEvents', 'damageCheck', 'critStats')),
                                dict((k, v) for k, v in replay.items() if k not in ('hits', 'shotEvents', 'roster', 'damageEvents', 'damageCheck', 'critStats')))
    out['replay'] = replay.get('replay')
    return out


# ---- tests ----------------------------------------------------------------------------------------------------------
def synthetic_pair():
    """The synthetic replay battle of test_replay_records with a live battle that saw only the first hit and the tracer."""
    replay = rr.convert(t.synthetic(), vehicle_names={(5, 104):'uk:Test', (1, 2):'germany:Bot'})[0]
    hits = [r for r in replay if r['type'] == 'hit']
    # A second hit, later: in the death-camera window, so the live battle has none.
    replay.append(dict(hits[0], id=str(len(hits) + 1), damage=77, gameTime=hits[0]['gameTime'] + 5.0))
    shots = [r for r in replay if r['type'] == 'shot']
    live_hit = dict(hits[0], id='1', receivedAt=5000.0, gameTime=hits[0]['gameTime'] - 0.1, warnings=[],
                    target={'parts':[]}, attacker={'parts':[]}, aim=[0.1, 0.2], traceCandidates=['s1'],
                    points=[dict(p, status='resolved', position=[1.0, 2.0, 3.0]) for p in hits[0]['points']])
    for k in ('replayAbsent', 'source'): live_hit.pop(k)
    live_tracer = dict(shots[0], id='s1', receivedAt=4999.0, gameTime=shots[0]['gameTime'] - 0.1,
                       source='received Avatar.showTracer', siegeState=1)
    command = {'schema':1, 'type':'shot', 'event':'command', 'id':'s0', 'receivedAt':4998.0, 'gameTime':1.0}
    live = {'id':'555-abc', 'source':'live', 'clientVersion':VERSION, 'map':'Test', 'playerVehicleId':10,
            'hits':[live_hit], 'shotEvents':[command, live_tracer], 'critEvents':[], 'warnings':[], 'roster':[], 'playerTeam':1}
    return replay, live


def gap_pair():
    """(replay, live): the synthetic battle whose replay lacks the second hit and the 480 -> 400 health tick, and a live
    battle that saw every hit and crit of the full replay 0.1 s earlier on its clock (plus a ram contact, a routine kind)."""
    full, live = synthetic_pair()
    hits = [r for r in full if r['type'] == 'hit']
    late = dict(hits[1], id='2', receivedAt=5005.0, gameTime=hits[1]['gameTime'] - 0.1, warnings=[],
                target={'parts':[]}, attacker={'parts':[]}, aim=[0.3, 0.4], traceCandidates=['s1', 's9'],
                points=[dict(p, status='resolved', position=[1.0, 2.0, 3.0]) for p in hits[1]['points']])
    for k in ('replayAbsent', 'source'): late.pop(k)
    crits = [dict(r, id='c%d' % (i + 1), receivedAt=5000.0 + i, gameTime=r['gameTime'] - 0.1)
             for i, r in enumerate(r for r in full if r['type'] == 'crit' and r['event'] != 'collision')]
    crits.append({'schema':1, 'type':'crit', 'event':'collision', 'id':'c99', 'gameTime':1001.0, 'pair':[30, 40]})
    live = dict(live, hits=live['hits'] + [late], critEvents=crits)
    replay = [r for r in full if not (r['type'] == 'hit' and r['id'] == '2')
              and not (r['type'] == 'crit' and r['event'] == 'health' and r.get('newHealth') == 400)]
    return replay, live


class SyntheticTests(unittest.TestCase):
    def setUp(self):
        self.replay, self.live = synthetic_pair()
        self.battle, self.report = rb.build(self.replay, self.live)

    def test_events_are_the_replays_marked_with_their_source(self):
        b = self.battle
        self.assertEqual((b['id'], b['source'], b['map']), ('555-abc', 'replay', 'Test'))
        self.assertEqual(len(b['hits']), len([r for r in self.replay if r['type'] == 'hit']))
        self.assertEqual(len(b['critEvents']), len([r for r in self.replay if r['type'] == 'crit']))
        self.assertEqual(b['roster'], [r for r in self.replay if r['type'] == 'roster'][-1]['vehicles'])

    def test_a_matched_hit_takes_the_live_scene_on_the_replay_clock(self):
        h = self.battle['hits'][0]
        self.assertEqual((h['id'], h['receivedAt'], h['aim'], h['traceCandidates']), ('1', 5000.0, [0.1, 0.2], ['s1']))
        self.assertEqual(h['gameTime'], [r for r in self.replay if r['type'] == 'hit'][0]['gameTime'])
        self.assertEqual(h['points'][0]['status'], 'resolved')
        self.assertNotIn('replayAbsent', h)

    def test_a_hit_the_recorder_did_not_see_is_published_scene_less(self):
        rest = self.battle['hits'][1:]
        self.assertTrue(rest)
        for h in rest:
            self.assertTrue(h['id'].startswith('r'))
            self.assertIn('replayAbsent', h)
            self.assertNotIn('target', h)
            self.assertTrue(all(p['status'] == 'replay-raw' for p in h['points']))
        self.assertEqual(self.report['hitsWithoutScene'], len(rest))
        self.assertTrue(any('have no in-game snapshot' in w for w in self.battle['warnings']))

    def test_the_own_shot_snapshot_and_command_are_attached(self):
        s = self.battle['shotEvents']
        self.assertEqual(s[0]['event'], 'command')   # before the tracer it preceded live
        tracer = [x for x in s if x.get('event') == 'tracer'][0]
        self.assertEqual((tracer['id'], tracer['receivedAt'], tracer['siegeState'], tracer['source']),
                         ('s1', 4999.0, 1, 'replay Avatar.showTracer'))
        ends = [x for x in s if x.get('event') in ('stop', 'explosion')]
        self.assertTrue(ends and all(e['tracerId'] == 's1' for e in ends))

    def test_without_a_live_record_every_hit_is_scene_less(self):
        battle, report = rb.build(self.replay, None, '555-replay')
        self.assertEqual(battle['id'], '555-replay')
        self.assertEqual(report['hitsWithScene'], 0)
        self.assertTrue(any('No live record' in w for w in battle['warnings']))

    def test_records_the_replay_lacks_are_published_from_the_live_record_once(self):
        """A special mode's replay the decoder read with gaps (the user, 11.11: nothing the recorder saw is lost): the
        live hit and health record it lacks are published, marked, counted, and the damage log holds each once."""
        from local_armor_inspector.damage_log import damage_log
        replay, live = gap_pair()
        full, _ = rb.build(self.replay, live)
        battle, report = rb.build(replay, live)
        self.assertEqual(report['liveOnly'], {'hit':1, 'crit:health':1, 'crit:collision':1})
        self.assertEqual(report['livePublished'], {'hit':1, 'crit:health':1})
        late = [h for h in battle['hits'] if h['id'] == '2']
        self.assertEqual(len(late), 1)
        h = late[0]
        self.assertEqual((h['source'], h[rb.LIVE_ONLY], h['damage'], h['aim']), ('live', True, 77, [0.3, 0.4]))
        self.assertAlmostEqual(h['gameTime'], 1007.5)   # the live 1007.4 on the replay clock (offset 0.1)
        self.assertAlmostEqual(h['liveGameTime'], 1007.4)
        self.assertNotIn('replayAbsent', h)
        health = [c for c in battle['critEvents'] if c.get('event') == 'health' and c.get('newHealth') == 400]
        self.assertEqual(len(health), 1)
        self.assertTrue(health[0][rb.LIVE_ONLY])
        self.assertAlmostEqual(health[0]['gameTime'], 1005.2)
        at = battle['critEvents'].index(health[0])   # in time order: after the replay's other tick of 1005.2
        before, after = battle['critEvents'][at - 1], battle['critEvents'][at + 1]
        self.assertEqual((before['event'], before['vehicleId'], before['gameTime'], after['gameTime']), ('health', 10, 1005.2, 1006.0))
        self.assertFalse(any(c.get('id') == 'c99' for c in battle['critEvents']))   # a routine kind: counted only
        self.assertTrue(any('not in the replay; they are shown as the recorder had them (crit:health 1, hit 1)' in w
                            for w in battle['warnings']))
        self.assertEqual((report['hits'], report['hitsWithScene'], report['hitsWithoutScene']), (2, 2, 0))
        # The damage log: the same sums as the battle whose replay had both records.
        events, check, _ = damage_log(battle['hits'], battle['critEvents'], battle['roster'])
        events_full, check_full, _ = damage_log(full['hits'], full['critEvents'], full['roster'])
        self.assertEqual(len(events), len(events_full))
        figures = lambda c: dict((k, c.get(k)) for k in ('vehicles', 'missing', 'surplus', 'mismatched', 'destroyed'))
        self.assertEqual(figures(check), figures(check_full))
        self.assertEqual(sum(x['damage'] for x in battle['hits']), sum(x['damage'] for x in full['hits']))

    def test_a_battle_whose_replay_has_everything_publishes_nothing_from_the_live_record(self):
        self.assertEqual((self.report['liveOnly'], self.report['livePublished']), ({}, {}))
        self.assertFalse(any(rb.LIVE_ONLY in r for k in ('hits', 'shotEvents', 'critEvents') for r in self.battle[k]))
        self.assertFalse(any('not in the replay' in w for w in self.battle['warnings']))


class ExporterTests(unittest.TestCase):
    """publish_replay writes the replay-made battle, and every later publish of that id keeps it so."""

    def test_publish_replay_and_a_later_republish_keep_the_replay_battle(self):
        from local_armor_inspector.exporter import read_data_file
        replay, live = synthetic_pair()
        root = tempfile.mkdtemp()
        try:
            os.makedirs(os.path.join(root, 'battles'))
            e = exporter(root)
            report = e.publish_replay('555-abc', replay, live)
            path = os.path.join(root, 'data', 'battles', '555-abc.js')
            first = read_data_file(path)
            self.assertEqual((first['source'], first['replay']['hits']), ('replay', report['hits']))
            e.publish(dict(live, hits=[], shotEvents=[], critEvents=[]))   # e.g. a model arriving: the live battle again
            again = read_data_file(path)
            self.assertEqual(len(again['hits']), report['hits'])
            self.assertEqual(again['source'], 'replay')
        finally:
            shutil.rmtree(root, ignore_errors=True)


def fixtures_ready():
    return t.fixtures_ready() and names_table() is not None


@unittest.skipUnless(fixtures_ready(), 'local replay and live-record fixtures, the client or the names table are absent')
class FourBattlesTests(unittest.TestCase):
    """Proof 1 (11.11): the four battles with both sources, published both ways."""

    def test_hits_scenes_crits_and_the_damage_log_are_todays(self):
        for name, arena, folder in FOUR:
            live, replay, names = battle_pair(name, arena, folder)
            self.assertEqual(names.missed, 0, name)
            c = compare(live, replay)
            h = c['hits']
            self.assertEqual((h['matched'], h['replayOnly'], h['liveOnly']), (h['live'], [], []), name)
            self.assertEqual(h['sceneEqual'], h['live'], name)
            self.assertEqual(h['fields'], {}, (name, h['fields']))
            self.assertEqual(c['crits']['equal'], c['crits']['hitsWithCrits'], (name, c['crits']))
            d = c['damageEvents']
            self.assertEqual((d['liveOnly'], d['replayOnly']), ([], []), name)
            # The one difference: a ram's contact - the replay has only the own vehicle's (the server's point, no sides).
            self.assertTrue(set(d['fields']) <= set(['contact: differ', 'contact: live only']), (name, d['fields']))
            self.assertEqual(c['damageCheck']['live'], c['damageCheck']['replay'], name)
            self.assertEqual(c['damageCheck']['rows'], {}, name)
            s = c['shotEvents']
            self.assertEqual((s['live'], s['matched'], s['liveOnly'], s['replayOnly'], s['order']), (s['replay'], s['live'], {}, {}, True), name)
            self.assertEqual(s['fields'], {}, (name, s['fields']))
            r = c['roster']
            self.assertEqual(r['matched'], r['live'], name)
            self.assertTrue(set(r['fields']) <= set(['defaultMaxHealth: live only', 'healthFactor: live only', 'maxHealthFrom: differ',
                                                     'maxHealth: differ',
                                                     # 03.12 (BACKLOG 138): the arena list's descriptor, the replay's own
                                                     'compactDescriptor: replay only']), (name, r['fields']))
            self.assertTrue(all(row[3] == 'descriptor' for row in r['maxHealth']), (name, r['maxHealth']))
            # 'destruction' (28.11, BACKLOG 132): the map objects broken, the replay's own (tests/test_shot_objects_hits.py)
            self.assertTrue(set(c['header']) <= set(['replay', 'source', 'warnings', 'destruction']), (name, c['header']))


def kill_cam_ready():
    return t.kill_cam_ready() and names_table() is not None


@unittest.skipUnless(kill_cam_ready(), 'the October kill-cam replays, their live records, the client or the names table are absent')
class KillCamTests(unittest.TestCase):
    """Proof 2 (11.11): the death-camera window's hits are published scene-less and the HP check has no gap."""

    def test_window_hits_published_and_no_hp_missing(self):
        expected = {'16434853064049700':9, '30838317949392403':1}
        for name, arena, folder in KILL_CAM:
            live, replay, _ = battle_pair(name, arena, folder)
            c = compare(live, replay)
            self.assertEqual(len(c['hits']['replayOnly']), expected[arena], name)
            self.assertEqual(c['hits']['liveOnly'], [], name)
            self.assertEqual(replay['replay']['hitsWithoutScene'], expected[arena], name)
            self.assertGreater(live['damageCheck']['missing'], 0, name)
            check = replay['damageCheck']
            self.assertEqual((check['missing'], check['surplus'], check['mismatched']), (0, 0, 0), name)



# ---- the shells of a replay-made hit (R73, 02.12.2026, outputs/replay-heatmap-missing-2026-12-02.md) -------------------
HEATMAP_FIXTURE = os.path.join(ROOT, 'tests', 'fixtures-local', 'replay-heatmap-2026-12-02', 'f-25fbaaf384453309.records.z')
# his battle's hits whose shooter has position packets around the shot (counted 03.12.2026 on the fixture)
MOTION_HITS = 26
SHELL_KINDS = {'ARMOR_PIERCING':0, 'ARMOR_PIERCING_CR':1, 'HOLLOW_CHARGE':2, 'HIGH_EXPLOSIVE':3}


class Vec(tuple):
    """The client's Math.Vector3 as far as shooter_block adds them and reads .y."""
    def __add__(self, other): return Vec(a + b for a, b in zip(self, other))
    y = property(lambda self: self[1])


def fake_client(effects=(7, 8), broken=()):
    """The client's items.vehicles, constants and the two extData packages as exporter.vehicle_descr, arena_descr,
    shooter_block and armor.shot_candidates use them: every descriptor builds a medium tier-8 vehicle of the type its bytes
    name with one gun whose AP and HE shells have the effects indices `effects`; a descriptor in `broken` raises as the
    client does for a type it no longer lists. `given` collects the descriptors built (base64), `exts` the extData passed
    to the ones built with it."""
    import base64
    import types
    from unittest.mock import patch
    given, exts = [], []

    def descr(compactDescr=None, extData=None, **_):
        text = base64.b64encode(compactDescr).decode('ascii')
        if text in broken: raise KeyError(6003)
        given.append(text)
        if extData: exts.append((text, extData))
        shots = []
        for kind, index in zip(('ARMOR_PIERCING', 'HIGH_EXPLOSIVE'), effects):
            shell = types.SimpleNamespace(name=kind, userString=kind, kind=kind, effectsIndex=index, caliber=100.0,
                                          piercingPowerRandomization=0.25, piercingPowerRandomizationType='NORMAL',
                                          type=types.SimpleNamespace())
            shots.append(types.SimpleNamespace(shell=shell, piercingPower=(200.0, 180.0), speed=900.0))
        name = 'test:' + compactDescr.decode('latin-1')
        return types.SimpleNamespace(
            type=types.SimpleNamespace(name=name, shortUserString=name[5:], level=8, tags=frozenset(['mediumTank']), role=0),
            gun=types.SimpleNamespace(shots=shots, shortUserString='gun', name='_100mm', shotDispersionAngle=0.0035,
                                      pitchLimits={'absolute':(-0.3, 0.1)}),
            chassis=types.SimpleNamespace(hullPosition=Vec((0.0, 1.0, 0.0))),
            hull=types.SimpleNamespace(turretPositions=[Vec((0.0, 0.5, 0.0))]),
            turret=types.SimpleNamespace(gunPosition=Vec((0.0, 0.25, 0.0)), name='turret'))

    items = types.ModuleType('items')
    items.vehicles = types.SimpleNamespace(VehicleDescr=descr)
    constants = types.SimpleNamespace(SHELL_TYPES_INDICES=SHELL_KINDS)
    progression = types.SimpleNamespace(EXT_DATA_PROGRESSION_KEY='vehPostProgression', EXT_DATA_SLOT_KEY='customRoleSlotTypeId')
    modifiers = types.SimpleNamespace(EXT_DATA_MODIFIERS_KEY='battleModifiers', BattleModifiers=lambda d: ('modifiers', d))
    from local_armor_inspector import exporter as ex
    # the memos key a descriptor by the factory it was built with, or by its text alone: none kept between tests
    ex._descr_cache.values = None
    ex._ARENA_DESCRS.clear()
    ex._SHOOTER_BLOCKS.clear()
    client = patch.dict(sys.modules, {'items':items, 'items.vehicles':items.vehicles, 'constants':constants,
                                      'post_progression_common':progression, 'battle_modifiers_common':modifiers})
    client.exts = exts
    return client, given


def assembled(records, scenes=None):
    """The battle replay_assemble makes of replay records with no live record (a battle made from the replay alone)."""
    from local_armor_inspector.exporter import Exporter
    from local_armor_inspector.replay_scene import FORMAT
    root = tempfile.mkdtemp()
    try:
        e = Exporter(root, root, VERSION, os.path.join(root, 'unused.wotmod'))
        battle, report = e.replay_assemble('f-0', records, None, None, None, scenes or {'format':FORMAT, 'hits':{}})[:2]
        return battle, report
    finally:
        shutil.rmtree(root, ignore_errors=True)


def ex_absent():
    from local_armor_inspector.exporter import SHOOTER_ABSENT_MODIFIERS
    return SHOOTER_ABSENT_MODIFIERS


class ReplayShellsTests(unittest.TestCase):
    """A hit the live recorder did not see gets the stock shells of its shooter's gun from his descriptor in the replay."""

    def setUp(self):
        import base64
        replay, self.live = synthetic_pair()
        self.hits = [r for r in replay if r['type'] == 'hit']
        self.shooter = self.hits[0]['attackerId']
        self.first, self.second = (base64.b64encode(b'first').decode('ascii'), base64.b64encode(b'second').decode('ascii'))
        # The shooter drove another vehicle from 1.5 s on the replay clock (a respawn mode): the second hit is his second life.
        start = self.hits[0]['gameTime'] - 1.0
        poses = {'type':'poses', 'serverTimeAtStart':start, 'compact':{self.shooter:self.first},
                 'lives':{self.shooter:[(0.0, self.first), (self.hits[1]['gameTime'] - start - 0.5, self.second)]}}
        self.replay = replay + [poses]

    def test_a_replay_made_hit_gets_the_shooter_and_his_shells_at_its_time(self):
        client, given = fake_client(effects=(self.hits[0]['effectsIndex'], 99))
        with client:
            battle, report = assembled(self.replay)
        hits = battle['hits']
        self.assertTrue(all(len(h['availableShells']) == 2 for h in hits), [h.get('shellStatus') for h in hits])
        self.assertEqual([h['shellsFrom'] for h in hits], ['replay', 'replay'])
        self.assertEqual([h['shooterFrom'] for h in hits], ['replay', 'replay'])
        self.assertEqual([len(h['shellCandidates']) for h in hits], [1, 1])
        self.assertEqual(hits[0]['shellCandidates'][0]['kind'], 'ARMOR_PIERCING')
        self.assertEqual([h['shellStatus'] for h in hits], ['matched', 'matched'])
        # each hit from the vehicle the shooter drove then (built bare for its type, then with his arena extData)
        self.assertEqual(list(collections.OrderedDict.fromkeys(given)), [self.first, self.second])
        # the block the recorder writes of the arena's descriptor (Recorder.capture), from the replay's
        self.assertEqual([h['attacker']['type'] for h in hits], ['test:first', 'test:second'])
        self.assertEqual([h['attacker']['compactDescriptor'] for h in hits], [self.first, self.second])
        first = hits[0]['attacker']
        self.assertEqual((first['gunDispersion'], first['gunHeight'], first['gunName'], first['turretName'], first['level'],
                          first['class'], first['partsFrom']), (0.0035, 1.75, '_100mm', 'turret', 8, 'mediumTank', 'rest pose'))
        self.assertEqual((report['shells']['made'], report['shells']['matched']), (2, 2))

    def test_a_hit_the_live_record_saw_gets_its_shooter_from_the_replay_too(self):
        client, given = fake_client()
        with client:
            from local_armor_inspector.exporter import Exporter
            from local_armor_inspector.replay_scene import FORMAT
            root = tempfile.mkdtemp()
            try:
                e = Exporter(root, root, VERSION, os.path.join(root, 'unused.wotmod'))
                battle = e.replay_assemble('555-abc', self.replay, self.live, None, None, {'format':FORMAT, 'hits':{}})[0]
            finally:
                shutil.rmtree(root, ignore_errors=True)
        seen = [h for h in battle['hits'] if h.get('id') == self.live['hits'][0]['id']]
        self.assertEqual(len(seen), 1)
        self.assertEqual((seen[0]['shooterFrom'], seen[0]['shellsFrom']), ('replay', 'replay'))
        self.assertIn(seen[0]['attacker']['compactDescriptor'], (self.first, self.second))

    def test_the_shooters_tree_slot_and_the_battles_modifiers_build_his_descriptor(self):
        """ClientArena.getVehicleType's extData from the replay: his roster row's vehPostProgression and role slot, the
        battle's modifiers from the replay header's mode block."""
        rows = [{'id':self.shooter, 'type':'test:first', 'vehPostProgression':[1073741812], 'customRoleSlotTypeId':3}]
        replay = [dict(r, mode={'battleModifiersDescr':[[1, 0.5]]}) if r['type'] == 'battle' else r for r in self.replay]
        replay = replay + [{'type':'roster', 'gameTime':self.hits[0]['gameTime'] - 5, 'vehicles':rows}]
        client, _ = fake_client()
        with client:
            battle, _ = assembled(replay)
        ext = dict(client.exts)[self.first]
        self.assertEqual(ext, {'vehPostProgression':[1073741812], 'customRoleSlotTypeId':3,
                               'battleModifiers':('modifiers', ((1, 0.5),))})
        self.assertNotIn('absent', battle['hits'][0]['attacker'])
        client, _ = fake_client()
        with client:
            battle, _ = assembled(replay[:1] and [dict(r, mode={}) if r['type'] == 'battle' else r for r in replay])
        self.assertEqual(battle['hits'][0]['attacker']['absent'], [ex_absent()])

    def test_without_a_descriptor_the_hit_keeps_no_shells_and_says_why(self):
        client, _ = fake_client(broken=(self.first,))
        replay = [r for r in self.replay if r['type'] != 'poses']
        poses = dict(self.replay[-1], lives={self.shooter:[(0.0, self.first)]})
        with client:
            battle, report = assembled(replay + [poses])
            bare, _ = assembled(replay)
        self.assertTrue(all(not h.get('availableShells') and not h.get('shellsFrom') for h in battle['hits']))
        self.assertTrue(all(h['shellStatus'].startswith('shooter descriptor unavailable: ') for h in battle['hits']))
        self.assertEqual(report['shells']['made'], 0)
        self.assertTrue(all(h['shellStatus'] == 'shooter descriptor unavailable: the replay records hold no poses'
                            for h in bare['hits']))

    def test_without_a_descriptor_a_hit_the_recorder_saw_keeps_its_block_and_says_so(self):
        client, _ = fake_client(broken=(self.first, self.second))
        with client:
            from local_armor_inspector.exporter import Exporter
            from local_armor_inspector.replay_scene import FORMAT
            root = tempfile.mkdtemp()
            try:
                e = Exporter(root, root, VERSION, os.path.join(root, 'unused.wotmod'))
                battle = e.replay_assemble('555-abc', self.replay, self.live, None, None, {'format':FORMAT, 'hits':{}})[0]
            finally:
                shutil.rmtree(root, ignore_errors=True)
        seen = [h for h in battle['hits'] if h.get('id') == self.live['hits'][0]['id']][0]
        self.assertEqual(seen['shooterFrom'], 'live')
        self.assertTrue(seen['shooterWhy'].startswith('shooter descriptor unavailable: '))
        self.assertEqual(seen['attacker'], self.live['hits'][0]['attacker'])

    def test_a_replay_made_battle_of_the_earlier_revision_is_stale(self):
        from local_armor_inspector import exporter as ex
        root = tempfile.mkdtemp()
        try:
            e = ex.Exporter(root, root, VERSION, os.path.join(root, 'unused.wotmod'))
            os.makedirs(os.path.join(root, 'data', 'battles'))
            with open(os.path.join(root, 'data', 'battles', 'f-0.js'), 'wb') as f: f.write(b'x')
            e.replay_kept = lambda name: True
            entry = {'stamp':e.stamp, 'size':1, 'refs':set(), 'replay':True}
            self.assertFalse(e.published_current('f-0', entry))
            self.assertTrue(e.published_current('f-0', dict(entry, replay=ex.REPLAY_PUBLISHED)))
        finally:
            shutil.rmtree(root, ignore_errors=True)


@unittest.skipUnless(os.path.isfile(HEATMAP_FIXTURE), 'the user\'s replay records of 02.12 (fixtures-local) are absent')
class HeatmapCaseTests(unittest.TestCase):
    """His case of 02.12.2026: f-25fbaaf384453309 (Westfield, client 2.4.2.1) was made from its replay alone - 26 hits, none
    with a shell, so the shot view had no heat map. Every one of them gets its shooter's shells, each from the descriptor
    the replay holds for that shooter."""

    def test_every_hit_of_his_battle_gets_its_shooter_from_the_replay(self):
        """BACKLOG 138 (03.12.2026): every hit's shooter block, shells and motion from the replay - the shot view's circle
        (gunDispersion, aim), its shell and the swapped view's pose. Red before: 0 of 26 with a shooter block."""
        from local_armor_inspector.replay_run import unpack_store
        from local_armor_inspector.replay_scene import lives_of
        with open(HEATMAP_FIXTURE, 'rb') as stream:
            records, _, info, scenes = unpack_store(stream.read())
        poses = next(r for r in records if r.get('type') == 'poses')
        client, given = fake_client()
        with client:
            battle, report = assembled(records, scenes)
        hits = battle['hits']
        self.assertEqual(len(hits), 26)
        made = [h for h in hits if h.get('shooterFrom') == 'replay' and h.get('shellsFrom') == 'replay'
                and h.get('availableShells') and isinstance(h.get('attacker'), dict)]
        self.assertEqual(len(made), 26, sorted(set(h.get('shellStatus') for h in hits)))
        for hit in hits:
            side = hit['attacker']
            self.assertIn(side['compactDescriptor'], [c for _, c in lives_of(poses, hit['attackerId'])], hit['id'])
            self.assertGreater(side['gunDispersion'], 0)
            self.assertEqual(side['partsFrom'], 'rest pose')
        # his roster's tree and slot went into each shooter's descriptor, as ClientArena.getVehicleType passes them
        rows = dict((r['id'], r) for r in battle['roster'])
        built = dict(client.exts)
        for hit in hits:
            ext = built[hit['attacker']['compactDescriptor']]
            row = rows[hit['attackerId']]
            self.assertEqual(ext.get('vehPostProgression'), row.get('vehPostProgression'), hit['id'])
        # the shooter's pose around his shot (the swapped view): from the replay's packets where he was in view
        moving = [h for h in hits if (h['attacker'].get('motion') or {}).get('from') == 'replay']
        self.assertEqual(len(moving), MOTION_HITS, len(moving))
        self.assertEqual(report['shells']['made'], 26)


def report():
    for name, arena, folder in FOUR + KILL_CAM:
        live, replay, names = battle_pair(name, arena, folder)
        print('=' * 10, name, 'names missed', names.missed if names else 'no table')
        for k, v in compare(live, replay).items():
            print(' %-13s %s' % (k, json.dumps(v, sort_keys=True, default=str)))


if __name__ == '__main__':
    if '--report' in sys.argv: report()
    else: unittest.main()
