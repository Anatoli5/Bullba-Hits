"""The hit archive (BACKLOG 139, 25.11): mod/local_armor_inspector/hit_archive.py and its job in Exporter.

Synthetic published battles in the shapes Exporter.publish writes: which hits are kept (a penetration, a ricochet
followed by a penetration, a not pierced HE hit, a crit; never a hit that ends in a ricochet), the 32-byte record's
round trip, the crit mask in the game's layout, the killing hit, idempotence (a battle or arena again adds nothing), an
interrupted append cut on load, and the backfill job over published files with its closing log line.
"""
import json
import logging
import math
import os
import tempfile
import unittest

from mod.local_armor_inspector import hit_archive as H
from mod.local_armor_inspector.exporter import Exporter, write_data

ME, ENEMY, OTHER = 101, 202, 303
SHELL = {'name': 'AP', 'kind': 'ARMOR_PIERCING', 'caliber': 100.0, 'alpha': 300.0, 'penetration100': 200.0,
         'effectsIndex': 7, 'source': 'attacker descriptor matched by effectsIndex'}
HE = dict(SHELL, name='HE', kind='HIGH_EXPLOSIVE', spallDamage=150.0, effectsIndex=8)


def point(effect, part=1, position=(0.1234, -0.5, 2.0), direction=(0.3, -0.1, -0.9), kind='ARMOR_PIERCING'):
    return {'effect': effect, 'part': part, 'position': list(position), 'direction': list(direction), 'caliber': 100.0,
            'shellKind': kind}


def hit(n, points, attacker=ME, target=ENEMY, damage=300, t=100.0, crits=None, shells=(SHELL,)):
    h = {'id': str(n), 'type': 'hit', 'gameTime': t, 'attackerId': attacker, 'targetId': target, 'damage': damage,
         'rangeAtImpact': 123.45, 'points': points, 'shellCandidates': [dict(s) for s in shells],
         'shellStatus': 'matched', 'target': {'compactDescriptor': 'CD%d' % target, 'type': 'x:T%d' % target}}
    if crits is not None: h['crits'] = crits
    return h


def battle(bid='1-a', arena=1, hits=(), roster=None):
    return {'id': bid, 'arenaId': arena, 'clientVersion': 'v.2.4.2.0', 'startedAt': 1795600000, 'source': 'replay',
            'playerVehicleId': ME, 'hits': list(hits), 'damageEvents': [],
            'roster': roster or [{'id': ME, 'maxHealth': 1000}, {'id': ENEMY, 'maxHealth': 1000},
                                 {'id': OTHER, 'maxHealth': 1000}]}


class SelectionTests(unittest.TestCase):
    def test_kept_and_left_out(self):
        self.assertTrue(H.selected(hit(1, [point(4)])))
        self.assertTrue(H.selected(hit(2, [point(0)])))
        # A ricochet followed by a penetration: its last point pierced.
        self.assertTrue(H.selected(hit(3, [point(1), point(4)])))
        # Ending in a ricochet: never, even with a crit tie on it.
        crit = {'items': [{'kind': 'device', 'type': 'track', 'state': 'destroyed', 'tie': 'time-only'}], 'code': None}
        self.assertFalse(H.selected(hit(4, [point(2)], crits=crit)))
        self.assertFalse(H.selected(hit(5, [point(4), point(1)])))
        # Not pierced: only HE, or with a crit.
        self.assertFalse(H.selected(hit(6, [point(3)], damage=0)))
        self.assertTrue(H.selected(hit(7, [point(3, kind='HIGH_EXPLOSIVE')], damage=0, shells=(HE,))))
        self.assertTrue(H.selected(hit(8, [point(3)], crits=crit)))
        self.assertFalse(H.selected(hit(9, [])))


class RecordTests(unittest.TestCase):
    def test_round_trip(self):
        for d in ((0.3, -0.1, -0.9), (0, 0, 1), (0, 0, -1), (-0.7, 0.7, 0.1), (1e-3, -1, 1e-3)):
            n = math.sqrt(sum(c * c for c in d))
            u, v = H.octa_encode(d)
            back = H.octa_decode(u, v)
            dot = sum(a * b / n for a, b in zip(d, back))
            self.assertLess(math.degrees(math.acos(min(1.0, dot))), 0.01)
        fields = {'battle': 3, 'config': 70000 % 65536, 'x': -1234, 'y': 5, 'z': 32767, 'u': -32767, 'v': 100,
                  'part': 2, 'outcome': 4 | (2 << 4), 'shell': 9, 'damage': 65535, 'mask': 0xFFFFFFFF, 'flags': 255,
                  'source': H.OWN_SHOT | H.KILLED, 'extra1': 1, 'extra2': 255, 'range': 1234, 'time': 65535}
        data = H.pack(fields)
        self.assertEqual(len(data), 32)
        back = H.unpack(data)
        for name in H.FIELDS: self.assertEqual(back[name], fields[name])
        self.assertEqual(back['effect'], 4)
        self.assertEqual(back['points'], 2)
        self.assertEqual(back['point'], [-12.34, 0.05, 327.67])

    def test_crit_mask_in_the_games_layout(self):
        crits = {'mask': 1 | (1 << 13) | (1 << 27) | H.STUN, 'items': [
            {'kind': 'device', 'type': 'engine', 'state': 'critical', 'from': 'hitDirection', 'tie': 'unique'},
            {'kind': 'crew', 'type': 'gunner', 'extra': 'gunner2', 'state': 'injured', 'tie': 'nearest'},
            {'kind': 'device', 'type': 'chassis', 'state': 'damaged', 'from': 'shotFlags', 'tie': 'unique'},
            {'kind': 'fire', 'type': 'fire', 'state': 'started', 'extra': 'engine', 'tie': 'unique'}], 'flags': 4}
        mask, flags, names = H.crit_fields(crits)
        # engine critical, ammoBay destroyed (from the mask), gunner (bit 24+3), the chassis as the track; no stun bit.
        self.assertEqual(mask, 1 | (1 << 13) | (1 << 27) | (1 << 4))
        self.assertEqual(flags, H.F_MASK | H.F_SHOT_FLAGS | H.F_FIRE | H.F_WEAK)
        self.assertEqual(names, ['gunner2'])


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = os.path.join(self.temp.name, 'archive')

    def tearDown(self):
        self.temp.cleanup()

    def sample(self, bid='1-a', arena=1):
        crit = {'schema': 1, 'code': 5, 'items': [{'kind': 'device', 'type': 'ammoBay', 'extra': 'ammoBay',
                                                   'state': 'destroyed', 'tie': 'unique'}], 'conflicts': []}
        return battle(bid, arena, [
            hit(1, [point(4)], t=100.0, damage=300),
            hit(2, [point(1), point(6, part=2)], t=101.0, damage=300, crits=crit),   # ricochet, then a penetration
            hit(3, [point(2)], t=102.0, damage=0),                                    # a ricochet: left out
            hit(4, [point(3, kind='HIGH_EXPLOSIVE')], t=103.0, damage=0, shells=(HE,)),
            hit(5, [point(4)], attacker=ENEMY, target=ME, t=104.0, damage=200),
            hit(6, [point(4)], attacker=OTHER, target=ENEMY, t=105.0, damage=150, shells=(SHELL, HE)),
        ])

    def test_battle_archived_once(self):
        store = H.Archive(self.folder)
        added, skipped = store.add_battle(self.sample())
        self.assertEqual((added, skipped), (5, {'notKept': 1}))
        store.save()
        records = H.read_records(os.path.join(self.folder, H.BINARY))
        self.assertEqual(len(records), 5)
        by_time = dict((r['time'], r) for r in records)
        second = by_time[10]
        self.assertEqual((second['effect'], second['points'], second['part']), (6, 2, 2))
        self.assertEqual(second['mask'], 1 << (12 + 1))
        self.assertEqual(store.tables['extras'][second['extra1']], 'ammoBay')
        self.assertEqual(by_time[0]['source'], H.OWN_SHOT)
        self.assertEqual(by_time[40]['source'], H.OWN_VEHICLE)
        # Hits 1, 2 and 6 take 300 + 300 + 150 of ENEMY's 1000 HP... then 0: the HE hit 4 dealt none; nobody killed.
        self.assertFalse(any(r['source'] & H.KILLED for r in records))
        self.assertEqual(by_time[50]['source'], H.OTHERS)
        self.assertTrue(by_time[0]['flags'] & H.F_SHELL_EXACT)
        self.assertFalse(by_time[50]['flags'] & H.F_SHELL_EXACT)   # two candidates: the key of both, flagged
        self.assertEqual(len(store.tables['shells'][by_time[50]['shell']]['shells']), 2)
        self.assertEqual(by_time[0]['point'], [0.12, -0.5, 2.0])
        # Again: the same id, or the same arena under another id, adds nothing.
        again = H.Archive(self.folder)
        self.assertEqual(again.add_battle(self.sample())[0], 0)
        self.assertEqual(again.add_battle(self.sample('f-1', 1))[0], 0)
        again.save()
        self.assertEqual(len(H.read_records(os.path.join(self.folder, H.BINARY))), 5)

    def test_killing_hit(self):
        hits = [hit(1, [point(4)], t=1.0, damage=600), hit(2, [point(4)], t=2.0, damage=150),
                hit(3, [point(4)], t=3.0, damage=250), hit(4, [point(4)], attacker=ENEMY, target=ME, t=4.0)]
        b = battle(hits=hits)
        # 1000 - 600 - 150 - 250 = 0: the third hit destroyed ENEMY; ME lost 300 of 1000.
        self.assertEqual(H.killing_hits(b), {2})
        # A fire between re-anchors the HP (healthAfter 300): 300 - 150 = 150, then - 250: still the third hit.
        b['damageEvents'] = [{'kind': 'fire', 'targetId': ENEMY, 'gameTime': 1.5, 'end': 1.9, 'damage': 100,
                              'healthAfter': 300}]
        self.assertEqual(H.killing_hits(b), {2})
        # The archive marks it in the source byte.
        store = H.Archive(self.folder)
        store.add_battle(b)
        killed = [r for r in H.read_records(os.path.join(self.folder, H.BINARY)) if r['source'] & H.KILLED]
        self.assertEqual([(r['time'], r['source'] & 3) for r in killed], [(20, H.OWN_SHOT)])

    def test_interrupted_append_cut(self):
        store = H.Archive(self.folder)
        store.add_battle(self.sample())
        store.save()
        store.add_battle(self.sample('2-b', 2))   # appended, the tables never written
        reopened = H.Archive(self.folder)
        self.assertEqual(reopened.cut, 5 * H.RECORD.size)
        self.assertFalse(reopened.has('2-b'))
        self.assertEqual(reopened.add_battle(self.sample('2-b', 2))[0], 5)
        reopened.save()
        self.assertEqual(len(H.read_records(os.path.join(self.folder, H.BINARY))), 10)

    def test_missing_records_refused(self):
        store = H.Archive(self.folder)
        store.add_battle(self.sample())
        store.save()
        os.remove(os.path.join(self.folder, H.BINARY))
        with self.assertRaises(ValueError): H.Archive(self.folder)


class JobTests(unittest.TestCase):
    def test_backfill_over_published_files(self):
        with tempfile.TemporaryDirectory() as root:
            battles = os.path.join(root, 'data', 'battles')
            os.makedirs(battles)
            for n in range(3):
                b = ArchiveTests.sample(None, '%d-x' % n, 10 + n)
                write_data(os.path.join(battles, b['id'] + '.js'), 'battle:' + b['id'], b)
            exporter = Exporter.__new__(Exporter)
            exporter.folder, exporter.jobs, exporter.job_index, exporter.job_seq = root, [], {}, 0
            with self.assertLogs('', level=logging.INFO) as logs:
                exporter.hit_archive_setup()
                self.assertEqual([j[2] for j in exporter.jobs], ['hitarchive'])
                steps = 0
                while exporter.run_hit_archive_job(): steps += 1
            self.assertEqual(steps, 2)
            self.assertTrue(any('hit archive backfill: 3 battles, 15 records' in line for line in logs.output), logs.output)
            # The next start finds nothing to take.
            again = Exporter.__new__(Exporter)
            again.folder, again.jobs, again.job_index, again.job_seq = root, [], {}, 0
            again.hit_archive_setup()
            self.assertEqual(again.jobs, [])
            self.assertEqual(len(H.read_records(os.path.join(root, 'archive', H.BINARY))), 15)


if __name__ == '__main__':
    unittest.main()
