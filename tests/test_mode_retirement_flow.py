# -*- coding: utf-8 -*-
"""The removed game modes through the exporter (18.12.2026, brief section 5): setup judges the last client change once
(mode_retirement.check against both clients' snapshots) and leaves ONE hangar message; the page's answers ('replayRetire'
through replay_library_command): 'later' and 'keep' move nothing, 'move' runs the sliced job - rolling replays, the
archived battles' files, the prepared maps no surviving mode uses (the raw set and, of the shared map store, the arena's
document and the packs no other arena names) - and records the outcome; a file that does not move leaves the group
'partial' and the next 'move' takes it alone; afterwards the page's lists name no moved battle and the replay list and
the battle files are brought after it. A second start for the same client judges nothing and says nothing. An old index
row (battle type only) takes the map and the type's names from its raw file's header.

    python -m pytest tests/test_mode_retirement_flow.py
"""
import json
import logging
import os
import tempfile
import unittest
from unittest import mock

from mod.local_armor_inspector import battle_store as B
from mod.local_armor_inspector import hit_archive as H
from mod.local_armor_inspector import mode_retirement as M
from mod.local_armor_inspector import replay_files as RF
from mod.local_armor_inspector import replay_library as RL
from mod.local_armor_inspector.exporter import Exporter, read_data_file

EVT, SH, RANDOM = 120, 29, 1
PAIR = ('v.1 #1~aaaa', 'v.2 #2~bbbb')
KEY = M.key_of(PAIR)


def put(path, data=b'x' * 100):
    if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
    with open(path, 'wb') as handle: handle.write(data)


def client(arenas, roots=(), spaces=()):
    scripts = dict(('scripts/arena_defs/%s.xml' % a, (1, 10)) for a in arenas)
    sources = [('pkg:scripts.pkg', scripts)]
    for root in roots: sources.append(('pkg:%s.pkg' % root, {'%s/scripts/client/x.pyc' % root: (3, 10)}))
    for a in spaces: sources.append(('pkg:%s.pkg' % a, {'spaces/%s/space.bin' % a: (4, 10)}))
    return sources


FILLER = ['a%d' % i for i in range(1, 9)]
OLD = client(['evt_map', 'evt_map2', 'base_map', 'plain'] + FILLER, ['evt'], ['evt_map', 'evt_map2', 'base_map', 'plain'])
NEW = client(['base_map', 'plain'] + FILLER, [], ['base_map', 'plain'])


class Snapshot(object):
    """The client snapshot as setup leaves it: this client's sources; the earlier client's stored one."""
    failed, missing = set(), set()
    sources = NEW

    def file_name(self, identity): return identity

    def path(self, name): return name

    def load(self, path): return ('id', OLD) if path == PAIR[0] else (None, None)


class Flow(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.game = os.path.join(self.temp.name, 'game')
        self.cfg = os.path.join(self.game, 'mods', 'configs', 'local.armor_inspector')
        self.replays = os.path.join(self.game, 'replays')
        os.makedirs(self.replays)
        put(os.path.join(self.cfg, 'data', 'client', 'versions.json'),
            json.dumps({'format': 1, 'current': PAIR[1], 'order': list(PAIR)}).encode())
        modes = {'E1-1': {'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'guiLabel': 'evt', 'geometryName': 'evt_map2'},
                 'E2-1': {'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'geometryName': 'evt_map2'},
                 'E3-1': {'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'geometryName': 'evt_map2'},
                 'E4-1': {'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'geometryName': 'evt_map2'},
                 'S1-1': {'bonusType': SH, 'bonusTypeName': 'BATTLE_ROYALE_SOLO', 'geometryName': 'base_map'},
                 'R1-1': {'bonusType': RANDOM, 'geometryName': 'plain'}}
        for name, mode in modes.items():
            for path in B.battle_files(self.cfg, name, every=True):
                if '.wotstream' not in path: put(path)
            put(os.path.join(self.cfg, 'battles', name + '.jsonl'),
                (json.dumps({'type': 'battle', 'id': name, 'mode': mode}) + '\n').encode())
        # prepared maps: the raw sets; the shared store - evt_map2's document names p1 and p2, base_map's p2 (shared)
        for arena in ('evt_map2', 'base_map'):
            put(os.path.join(self.cfg, 'mapraw', arena, 'manifest.js'), b'm' * 1000)
        put(os.path.join(self.cfg, 'mapstore', 'maps', 'evt_map2.js'),
            b'MapStore.map({"arena":"evt_map2","packs":{"p1":{},"p2":{}}});\n')
        put(os.path.join(self.cfg, 'mapstore', 'maps', 'base_map.js'),
            b'MapStore.map({"arena":"base_map","packs":{"p2":{}}});\n')
        put(os.path.join(self.cfg, 'mapstore', 'packs', 'p1.js'), b'1' * 5000)
        put(os.path.join(self.cfg, 'mapstore', 'packs', 'p2.js'), b'2' * 7000)
        # replays: E1's rolling, E4's starred, the player's own
        self.files = {'E1-1': 'bh_20261212_0031_evt_map2.wotreplay', 'E4-1': '20261212_0040_evt_map2.wotreplay'}
        for f in list(self.files.values()) + ['my_evt.wotreplay', 'bh_plain.wotreplay']:
            put(os.path.join(self.replays, f), b'r' * 1000)
        library = RL.Library(self.replays, self.cfg)
        state = library.read()
        state['battles'] = {'E1-1': {'file': self.files['E1-1'], 'state': 'rolling', 'at': 1.0},
                            'E4-1': {'file': self.files['E4-1'], 'state': 'kept', 'at': 2.0},
                            'R1-1': {'file': 'bh_plain.wotreplay', 'state': 'rolling', 'at': 3.0}}
        library.write(state)
        RL.take_changes()
        RF.write_cache(self.cfg, dict((rel, {'entry': {'file': rel, 'battleType': bt, 'map': m}}) for rel, bt, m in (
            (self.files['E1-1'], EVT, 'evt_map2'), (self.files['E4-1'], EVT, 'evt_map2'), ('my_evt.wotreplay', EVT, 'evt_map2'),
            ('bh_plain.wotreplay', RANDOM, 'plain'))))
        archive = H.Archive(os.path.join(self.cfg, 'archive'))
        for name in modes:
            if name != 'E3-1': archive.add_battle({'id': name, 'arenaId': None, 'hits': []})
        archive.save()
        self.exporter = self.start()

    def start(self):
        """The exporter as setup leaves it; index rows: E1 full, the others written before summary_mode carried names."""
        exporter = Exporter(self.game, self.cfg, 'version\n', os.path.join(self.temp.name, 'unused.wotmod'))
        exporter.client_state = Snapshot()
        for name, bonus in (('E1-1', EVT), ('E2-1', EVT), ('E3-1', EVT), ('E4-1', EVT), ('S1-1', SH), ('R1-1', RANDOM)):
            exporter.summaries[name] = {'id': name, 'startedAt': 1.0, 'hits': 1, 'battleType': bonus}
            exporter.published[name] = {'stamp': 's', 'refs': set(), 'summary': {'id': name}}
        exporter.summaries['E1-1'].update(geometry='evt_map2', bonusTypeName='EVT_FUN', guiLabel='evt')
        exporter.write_index()
        exporter.write_published()
        return exporter

    def tearDown(self):
        self.temp.cleanup()

    def answer(self, answer, include=False):
        return self.exporter.replay_library_command({'action': 'retire', 'transition': KEY, 'group': str(EVT),
                                                     'answer': answer, 'includeKept': include})

    def run_jobs(self):
        steps = 0
        payload = self.exporter.job_index[('retire', '%s|%s' % (KEY, EVT))][3]      # as queued: with its tick
        while self.exporter.run_retire_job(payload):
            steps += 1
            self.assertLess(steps, 200)

    def group(self):
        return next(g for g in M.read(self.cfg)['transitions'][KEY]['groups'] if g['key'] == str(EVT))

    def test_judged_once_message_once(self):
        self.assertIsNone(self.exporter.take_hangar_message())          # setup has not looked yet
        self.exporter.mode_review()
        text = self.exporter.take_hangar_message()
        self.assertIn('removed Evt Fun', text)
        self.assertIn('Bullba Replays > Settings', text)
        self.assertEqual(self.exporter.take_hangar_message(), '')         # once
        g = self.group()
        self.assertEqual((g['verdict'], g['status']), ('removed', 'pending'))
        # the old rows took the map and the names from their headers: E2's battle files are in the plan, E3 not archived
        self.assertEqual(g['counts']['battles'], 2)
        self.assertEqual(g['own'], ['my_evt.wotreplay'])
        sh = next(x for x in M.read(self.cfg)['transitions'][KEY]['groups'] if x['key'] == str(SH))
        self.assertEqual(sh['verdict'], 'kept')
        # a second start for the same client: nothing judged, no message
        again = self.start()
        with mock.patch.object(M, 'judge', side_effect=AssertionError('judged twice')):
            again.mode_review()
        self.assertIsNone(again.take_hangar_message())
        with mock.patch.object(M, 'HANGAR_MESSAGE', False):
            third = self.start()
            os.remove(os.path.join(self.cfg, 'replay', M.RECORD))
            third.mode_review()
            self.assertEqual(third.take_hangar_message(), '')

    def test_later_keep_move(self):
        self.exporter.mode_review()
        self.assertTrue(self.answer('later'))
        self.assertEqual(self.group()['status'], 'pending')
        self.assertTrue(self.answer('keep'))
        self.assertEqual(self.group()['status'], 'kept')
        self.assertNotIn(('retire', '%s|%s' % (KEY, EVT)), self.exporter.job_index)
        self.assertTrue(os.path.isfile(os.path.join(self.replays, self.files['E1-1'])))
        view = read_data_file(os.path.join(self.cfg, 'data', 'replays.js'))
        self.assertEqual([(g['key'], g['status'], g['mark']) for g in view['review']], [(str(EVT), 'kept', False)])
        # by hand from Settings, later
        self.assertFalse(self.exporter.replay_library_command({'action': 'retire', 'transition': KEY, 'group': str(EVT),
                                                                'answer': 'drop'}))
        self.assertTrue(self.answer('move'))
        self.assertIn(('retire', '%s|%s' % (KEY, EVT)), self.exporter.job_index)
        with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
            self.run_jobs()
        self.assertEqual(self.group()['status'], 'done')
        self.assertTrue(any('moved to recycle at the player' in line for line in logs.output), logs.output)
        recycle = os.path.join(self.cfg, 'recycle')
        self.assertTrue(os.path.isfile(os.path.join(recycle, 'game-replays', self.files['E1-1'])))
        for name in ('E1-1', 'E2-1'):
            self.assertFalse(os.path.exists(os.path.join(self.cfg, 'data', 'battles', name + '.js')))
        for name in ('E3-1', 'E4-1', 'S1-1', 'R1-1'):                     # not archived, starred, other modes
            self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'data', 'battles', name + '.js')), name)
        for f in (self.files['E4-1'], 'my_evt.wotreplay', 'bh_plain.wotreplay'):
            self.assertTrue(os.path.isfile(os.path.join(self.replays, f)), f)
        # maps: evt_map2's raw set, its store document and the pack only it names; base_map's and the shared pack stay
        self.assertTrue(os.path.isdir(os.path.join(recycle, 'mapraw', 'evt_map2')))
        self.assertTrue(os.path.isfile(os.path.join(recycle, 'mapstore', 'maps', 'evt_map2.js')))
        self.assertTrue(os.path.isfile(os.path.join(recycle, 'mapstore', 'packs', 'p1.js')))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'mapstore', 'packs', 'p2.js')))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'mapstore', 'maps', 'base_map.js')))
        self.assertTrue(os.path.isdir(os.path.join(self.cfg, 'mapraw', 'base_map')))
        # the page's lists and the catalogue follow
        index = read_data_file(os.path.join(self.cfg, 'data', 'index.js'))
        self.assertEqual(set(r['id'] for r in index['battles']), {'E3-1', 'E4-1', 'S1-1', 'R1-1'})
        self.assertIn(('replayfiles', ''), self.exporter.job_index)
        self.assertIn(('battlefiles', ''), self.exporter.job_index)
        self.assertIn(self.files['E1-1'], RL.take_changes())
        # the hit archive keeps every battle
        self.assertEqual(len(H.Archive(os.path.join(self.cfg, 'archive')).battle_ids), 5)

    def test_partial_then_retry(self):
        self.exporter.mode_review()
        locked = os.path.join(self.cfg, 'data', 'battles', 'E2-1.js')
        real = B.recycle

        def recycle(cfg, path, base=None, under=None):
            if os.path.abspath(path) == os.path.abspath(locked): raise OSError(13, 'in use')
            return real(cfg, path, base, under)
        self.answer('move', include=True)
        with mock.patch.object(B, 'recycle', recycle):
            self.run_jobs()
        g = self.group()
        self.assertEqual((g['status'], g['failed']), ('partial', [locked]))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'recycle', 'game-replays', self.files['E4-1'])))  # ticked
        self.answer('move')
        self.run_jobs()
        self.assertEqual(self.group()['status'], 'done')
        self.assertFalse(os.path.exists(locked))


if __name__ == '__main__':
    unittest.main()
