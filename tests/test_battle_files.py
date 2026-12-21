# -*- coding: utf-8 -*-
"""Per-battle files follow the battle's replay (BACKLOG 140, the user 25.11 and 17.12): when the replay limit removes a
replay, that battle's other files go to CFG/recycle/ (never deleted); a battle with no replay goes too, but only once the
hit archive holds it; a battle the archive lacks, a starred (kept) replay's battle and a battle inside the limit stay.

His case on a temporary folder: a CFG with battles of every kind, the replay limit's own prune removing the oldest replay,
then the export thread's job; the page's lists (data/index.js, data/published.json, replay/index.json) name no moved battle.
"""
import json
import logging
import os
import tempfile
import time
import unittest

from mod.local_armor_inspector import battle_store as B
from mod.local_armor_inspector import hit_archive as H
from mod.local_armor_inspector import map_raw
from mod.local_armor_inspector.exporter import Exporter, read_data_file, write_data
from mod.local_armor_inspector.replay_library import Library

T = 1795600000.0            # the oldest rolling replay's battle start
INSIDE = '700-aaaaaaaaaaaa'     # its replay inside the limit: everything stays
NEWER = '800-bbbbbbbbbbbb'      # the newest battle, its replay inside the limit
CUT = '600-cccccccccccc'        # its replay removed by the limit's prune: all its files go
OLD = '100-dddddddddddd'        # the recorder's era, no replay, archived: goes
UNARCHIVED = '200-eeeeeeeeeeee' # no replay, the archive lacks it: stays
STARRED = '300-ffffffffffff'    # an old battle whose replay was kept forever: stays
RECENT = '900-111111111111'     # no replay (its copy failed) but newer than the oldest replay: stays
FILE = 'f-0123456789abcdef'     # a replay file's battle (no recorder battle), its file gone, old, archived: goes

CURRENT_INDEX = ('entries.bin', 'packages.json', 'chunks.txt', 'deps2.json')   # today's package table (map_raw.Packages)

STARTS = {INSIDE: T + 100, NEWER: T + 200, CUT: T - 100, OLD: T - 90 * 86400, UNARCHIVED: T - 80 * 86400,
          STARRED: T - 70 * 86400, RECENT: T + 150, FILE: T - 60 * 86400}


def put(path, data=b'x' * 100):
    if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
    with open(path, 'wb') as handle: handle.write(data)


class BattleFilesFollowTheReplay(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.game = os.path.join(self.temp.name, 'game')
        self.cfg = os.path.join(self.game, 'mods', 'configs', 'local.armor_inspector')
        self.replays = os.path.join(self.game, 'replays')
        os.makedirs(self.replays)
        os.makedirs(self.cfg)
        # Every per-battle store of every battle.
        for name in STARTS:
            for path in B.battle_files(self.cfg, name, every=True):
                if '.wotstream' in path: continue
                put(path)
        # Map raw sets: one of today's manifest, one of an old format (02_malinovka, version 3).
        put(map_raw.manifest_path(os.path.join(self.cfg, 'mapraw'), '01_karelia'),
            ('MapRaw.manifest({"arena":"01_karelia","version":%d,"files":[]});\n' % map_raw.MANIFEST_VERSION).encode())
        put(map_raw.manifest_path(os.path.join(self.cfg, 'mapraw'), '02_malinovka'),
            b'MapRaw.manifest({"arena":"02_malinovka","version":3,"files":[]});\n')
        put(os.path.join(self.cfg, 'mapraw', '02_malinovka', 'part-0.bin'))
        # 1.11's leftovers (21.12): res/ and, in index/, the per-package .pkg.idx and deps.json; index/'s own files stay.
        put(os.path.join(self.cfg, 'mapraw', 'res', '0027c190-a4df2886-Basket_01.model.js'))
        put(os.path.join(self.cfg, 'mapraw', 'res', '0027c190-a4df2886-Basket_01.model.js.size'))
        for name in ('01_karelia.pkg.idx', 'shared_content.pkg.idx', 'deps.json') + CURRENT_INDEX:
            put(os.path.join(self.cfg, 'mapraw', 'index', name))
        # The replays: three marked files under a limit of 2 (CUT the oldest), the starred one unmarked.
        files = {CUT: 'bh_cut.wotreplay', INSIDE: 'bh_inside.wotreplay', NEWER: 'bh_newer.wotreplay'}
        for name, file in files.items():
            put(os.path.join(self.replays, file))
            os.utime(os.path.join(self.replays, file), (STARTS[name], STARTS[name]))
        put(os.path.join(self.replays, 'starred.wotreplay'))
        manifest = {'format': 3, 'enabled': True, 'limit': 2, 'limitChosen': True, 'gameSetting': 1, 'removed': {},
                    'battles': dict((n, {'file': f, 'state': 'rolling', 'at': STARTS[n]}) for n, f in files.items())}
        manifest['battles'][STARRED] = {'file': 'starred.wotreplay', 'state': 'kept', 'at': STARTS[STARRED]}
        put(os.path.join(self.cfg, 'replay', 'library.json'), json.dumps(manifest).encode())
        # The limit's own prune (what Library.add runs after a battle) removes CUT's replay.
        library = Library(self.replays, self.cfg)
        state = library.read()
        self.assertEqual(library.prune(state), ['bh_cut.wotreplay'])
        library.write(state)
        # The hit archive holds every battle but UNARCHIVED.
        archive = H.Archive(os.path.join(self.cfg, 'archive'))
        for name in STARTS:
            if name != UNARCHIVED: archive.add_battle({'id': name, 'arenaId': None, 'hits': []})
        archive.save()
        # The exporter as setup leaves it: every battle in the index, the published state and the replay index.
        self.exporter = Exporter(self.game, self.cfg, 'version\n', os.path.join(self.temp.name, 'unused.wotmod'))
        for name, started in STARTS.items():
            self.exporter.summaries[name] = {'id': name, 'startedAt': started, 'hits': 1}
            self.exporter.published[name] = {'stamp': 's', 'refs': set(), 'summary': {'id': name, 'startedAt': started}}
            self.exporter.replay_state()[name] = {'status': 'used', 'records': 100}
        self.exporter.write_index()
        self.exporter.write_published()
        self.exporter.write_replay_state()

    def tearDown(self):
        self.temp.cleanup()

    def run_job(self):
        self.exporter.queue_battle_files()
        self.assertIn(('battlefiles', ''), self.exporter.job_index)
        with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
            steps = 0
            while self.exporter.run_battle_files_job():
                steps += 1
                self.assertLess(steps, 100)
        return logs.output

    def test_files_follow_the_replay(self):
        logs = self.run_job()
        gone, stay = {CUT, OLD, FILE}, set(STARTS) - {CUT, OLD, FILE}
        for name in gone:
            for path in B.battle_files(self.cfg, name, every=True):
                if '.wotstream' in path: continue
                self.assertFalse(os.path.exists(path), path)
                rel = os.path.relpath(path, self.cfg)
                self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'recycle', rel)), rel)
        for name in stay:
            for path in B.battle_files(self.cfg, name, every=True):
                if '.wotstream' in path: continue
                self.assertTrue(os.path.isfile(path), path)
        # The page's lists name no moved battle.
        index = read_data_file(os.path.join(self.cfg, 'data', 'index.js'))
        self.assertEqual(set(row['id'] for row in index['battles']), stay)
        with open(os.path.join(self.cfg, 'data', 'published.json'), 'rb') as handle:
            self.assertEqual(set(json.loads(handle.read().decode())['battles']), stay)
        with open(os.path.join(self.cfg, 'replay', 'index.json'), 'rb') as handle:
            self.assertEqual(set(json.loads(handle.read().decode())['battles']), stay)
        # The old-format map set to recycle, today's stays.
        self.assertFalse(os.path.exists(os.path.join(self.cfg, 'mapraw', '02_malinovka')))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'recycle', 'mapraw', '02_malinovka', 'part-0.bin')))
        self.assertTrue(map_raw.manifest_current(os.path.join(self.cfg, 'mapraw'), '01_karelia'))
        # 1.11's leftovers to recycle; today's package table stays.
        mapraw, recycled = os.path.join(self.cfg, 'mapraw'), os.path.join(self.cfg, 'recycle', 'mapraw')
        self.assertFalse(os.path.exists(os.path.join(mapraw, 'res')))
        self.assertTrue(os.path.isfile(os.path.join(recycled, 'res', '0027c190-a4df2886-Basket_01.model.js.size')))
        self.assertEqual(sorted(os.listdir(os.path.join(mapraw, 'index'))), sorted(CURRENT_INDEX))
        self.assertEqual(sorted(os.listdir(os.path.join(recycled, 'index'))),
                         ['01_karelia.pkg.idx', 'deps.json', 'shared_content.pkg.idx'])
        self.assertTrue(any('res, index/ old files: 3' in line for line in logs), logs)
        # One line with the counts and megabytes.
        self.assertTrue(any('Battle files: 3 battles' in line and 'MB' in line for line in logs), logs)
        # The hit archive is never touched.
        self.assertEqual(len(H.Archive(os.path.join(self.cfg, 'archive')).battle_ids), len(STARTS) - 1)
        # Again: nothing more to move, and the map check of a new session finds nothing either.
        self.exporter.queue_battle_files()
        self.assertFalse(self.exporter.run_battle_files_job())
        self.assertEqual(map_raw.stale_sets(mapraw), [])
        self.assertEqual(map_raw.stale_sets(os.path.join(self.temp.name, 'absent')), [])

    def test_nothing_moves_with_the_limit_off(self):
        Library(self.replays, self.cfg).set_mode(False)
        self.exporter.queue_battle_files()
        while self.exporter.run_battle_files_job(): pass
        for name in STARTS:
            self.assertTrue(os.path.isfile(B.battle_files(self.cfg, name)[0]), name)

    def test_busy_battle_stays(self):
        # A battle whose replay job is still queued (or the one being recorded) is never moved.
        self.exporter.replay_state()[OLD] = {'status': 'pending'}
        self.exporter.current = {'id': FILE}
        self.run_job()
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'battles', OLD + '.jsonl')))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'data', 'battles', FILE + '.js')))
        self.assertFalse(os.path.exists(os.path.join(self.cfg, 'data', 'battles', CUT + '.js')))

    def test_recycle_keeps_an_earlier_copy(self):
        first = os.path.join(self.cfg, 'battles', 'x.txt')
        put(first, b'one')
        self.assertEqual(B.recycle(self.cfg, first), 3)
        put(first, b'two!')
        self.assertEqual(B.recycle(self.cfg, first), 4)
        folder = os.path.join(self.cfg, 'recycle', 'battles')
        contents = sorted(open(os.path.join(folder, n), 'rb').read() for n in os.listdir(folder) if n.startswith('x.txt'))
        self.assertEqual(contents, [b'one', b'two!'])
        self.assertEqual(B.recycle(self.cfg, first), 0)


if __name__ == '__main__':
    unittest.main()
