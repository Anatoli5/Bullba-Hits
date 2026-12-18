# -*- coding: utf-8 -*-
"""The list of replay files follows the replays folder without reading what it already knows (18.12.2026, BACKLOG 189,
outputs/replays-shared-data-brief-2026-12-18.md section 2). The mod side, on a temporary game folder:
  unchanged   a second pass reads no replay (header nor results)
  battle      a new battle at a full limit with the viewer closed: Library.add copies the game's file and removes the
              oldest marked one; the job with the limit's changes (replay_library.take_changes) reads the new file
              alone, lists no folder, the expired entry is gone, a kept (unmarked) file stays
  manual      a file added by hand, one replaced under the same name (size or time changed), one removed: only the added
              and the replaced are read
  star        the keep star renames a file: its entry is carried over unread, its id and tile unchanged
  broken      a file being written (one block, then whole): its first verdict is not final - read again once it changed;
              a file that cannot be opened is not cached
  folder      replays/ that cannot be listed is not an empty folder: the last list and cache stay
  same        the incremental list equals a fresh whole scan (entries, ids, order)
Reads are counted at the file opens of the two modules that read replays (replay_files, replay_library).
"""
import io
import json
import os
import shutil
import struct
import tempfile
import time
import unittest

from mod.local_armor_inspector import replay_files as RF
from mod.local_armor_inspector import replay_library as RL

MAGIC = 0x11343212


def replay(when, player='Player', mapname='05_prohorovka', results=True, damage=1000, pad=0):
    block = {'dateTime': when, 'playerName': player, 'playerID': 7, 'mapName': mapname, 'mapDisplayName': mapname,
             'gameplayID': 'ctf', 'battleType': 1, 'playerVehicle': 'ussr-R04_T-34',
             'vehicles': {'1': {'vehicleType': 'ussr:R04_T-34', 'team': 1, 'maxHealth': 900, 'name': player}}}
    parts = [json.dumps(block).encode('utf-8')]
    if results:
        parts.append(json.dumps([{'arenaUniqueID': 123, 'common': {'winnerTeam': 1, 'guiType': 1},
                                  'personal': {'a': {'team': 1, 'damageDealt': damage, 'kills': 2}},
                                  'players': {'1': {'team': 1}, '2': {'team': 2}}}, {}]).encode('utf-8'))
    out = struct.pack('<II', MAGIC, len(parts))
    for p in parts: out += struct.pack('<I', len(p)) + p
    # the stream's sizes (replay_source.final_header) and its bytes
    return out + struct.pack('<II', 16 + pad, 16 + pad) + b'\0' * (16 + pad)


class Counting(object):
    """open() of the replay-reading modules, counted for .wotreplay files."""
    def __init__(self):
        self.reads = []

    def __call__(self, path, *a, **k):
        if str(path).endswith('.wotreplay') and (a[:1] or [k.get('mode', 'r')])[0].startswith('r'):
            self.reads.append(os.path.basename(str(path)))
        return io.open(path, *a, **k)


class Catalogue(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.replays = os.path.join(self.root, 'replays')
        self.cfg = os.path.join(self.root, 'cfg')
        os.makedirs(self.replays)
        os.makedirs(os.path.join(self.cfg, 'replay'))
        self.count = Counting()
        RF.open = RL.open = self.count
        RL.take_changes()

    def tearDown(self):
        del RF.open, RL.open
        shutil.rmtree(self.root, ignore_errors=True)

    def put(self, name, data, mtime):
        path = os.path.join(self.replays, name)
        with io.open(path, 'wb') as h: h.write(data)
        os.utime(path, (mtime, mtime))
        return path

    def scan(self, changes=None):
        work = RF.Scan(self.cfg, self.replays, RL.Library(self.replays, self.cfg), 'v.2.4.2.2 #1020', changes=changes)
        for _ in work.steps(): pass
        return work

    def reads(self):
        out, self.count.reads = self.count.reads, []
        return out

    def fill(self, n, base=1800000000):
        for i in range(n):
            self.put('bh_2026120%d_2200_x.wotreplay' % i, replay('0%d.12.2026 22:00:00' % (i + 1)), base + i * 600)

    def test_unchanged_and_same_as_fresh(self):
        self.fill(4)
        self.put('kept.wotreplay', replay('10.12.2026 20:00:00', damage=3000), 1799000000)
        first = self.scan()
        self.assertEqual(first.read, 5)
        self.reads()
        again = self.scan()
        self.assertEqual(self.reads(), [], 'an unchanged folder: no replay read')
        self.assertEqual((again.read, again.cached), (0, 5))
        self.assertEqual(again.value, first.value)
        tile = [f for f in again.value['files'] if f['file'] == 'kept.wotreplay'][0]
        self.assertEqual(tile['results']['damageDealt'], 3000, 'the tile keeps its details')

    def test_new_battle_at_full_limit_viewer_closed(self):
        self.fill(3)
        self.put('kept.wotreplay', replay('10.11.2026 20:00:00'), 1790000000)
        lib = RL.Library(self.replays, self.cfg)
        state = lib.read()
        state['limit'] = 3
        lib.write(state)
        self.scan()
        self.reads()
        RL.take_changes()
        game = self.put('replay_last_battle.wotreplay', replay('18.12.2026 21:00:00', damage=4321), 1800100000)
        made = lib.add('500-abcdefabcdef', game, 1800099000, arena=None)
        self.assertTrue(made and os.path.basename(made).startswith('bh_'))
        changes = RL.take_changes()
        self.assertIn('bh_20261200_2200_x.wotreplay', changes, 'the departure noted')
        self.reads()
        listing = RF.listing
        RF.listing = None           # the folder is not listed: the limit's changes alone are looked at
        try: work = self.scan(changes)
        finally: RF.listing = listing
        names = sorted(self.reads())
        self.assertEqual(names, sorted([os.path.basename(made)] * 2 + ['replay_last_battle.wotreplay'] * 2),
                         'only the new files read (header and results each)')
        files = dict((f['file'], f) for f in work.value['files'])
        self.assertNotIn('bh_20261200_2200_x.wotreplay', files, 'the expired rolling entry gone')
        self.assertIn('kept.wotreplay', files, 'the kept file intact')
        self.assertTrue(os.path.isfile(os.path.join(self.replays, 'kept.wotreplay')))
        new = [f for f in work.value['files'] if f['file'] in (os.path.basename(made), 'replay_last_battle.wotreplay')]
        self.assertEqual(len(new), 1, 'the copy and the game file are one battle, listed once')
        self.assertEqual(new[0]['results']['damageDealt'], 4321, 'a complete tile at once')
        # the same as a fresh scan
        os.remove(RF.cache_path(self.cfg))
        fresh = self.scan()
        self.assertEqual(fresh.value, work.value)

    def test_manual_add_replace_remove(self):
        self.fill(4)
        self.scan()
        self.reads()
        self.put('mine.wotreplay', replay('12.12.2026 12:00:00'), 1800500000)
        self.put('bh_20261201_2200_x.wotreplay', replay('02.12.2026 22:00:00', damage=77, pad=8), 1800000600)  # size changed
        self.put('bh_20261202_2200_x.wotreplay', replay('03.12.2026 22:00:00', damage=55), 1800009999)  # time changed
        os.remove(os.path.join(self.replays, 'bh_20261203_2200_x.wotreplay'))
        work = self.scan()
        self.assertEqual(sorted(set(self.reads())), ['bh_20261201_2200_x.wotreplay', 'bh_20261202_2200_x.wotreplay',
                                                     'mine.wotreplay'])
        files = dict((f['file'], f) for f in work.value['files'])
        self.assertNotIn('bh_20261203_2200_x.wotreplay', files)
        self.assertEqual(files['bh_20261201_2200_x.wotreplay']['results']['damageDealt'], 77)
        self.assertEqual(files['bh_20261202_2200_x.wotreplay']['results']['damageDealt'], 55)

    def test_star_rename_unread(self):
        self.fill(2)
        lib = RL.Library(self.replays, self.cfg)
        RL.take_changes()
        game = self.put('replay_last_battle.wotreplay', replay('18.12.2026 21:00:00'), 1800100000)
        made = lib.add('500-abcdefabcdef', game, 1800099000, arena=None)
        os.remove(game)
        self.scan()
        before = [f for f in self.scan().value['files'] if f['file'] == os.path.basename(made)][0]
        RL.take_changes()
        self.reads()
        self.assertTrue(lib.keep('500-abcdefabcdef', True))
        work = self.scan(RL.take_changes())
        self.assertEqual(self.reads(), [], 'the renamed file is not read')
        self.assertEqual(work.renamed, 1)
        after = [f for f in work.value['files'] if f['id'] == before['id']]
        self.assertEqual(len(after), 1)
        self.assertEqual(after[0]['file'], os.path.basename(made)[len(RL.MARK):])
        self.assertTrue(after[0]['kept'] and not after[0]['mark'])
        self.assertEqual(after[0]['results'], before['results'])

    def test_interrupted_write_and_unreadable(self):
        whole = replay('05.12.2026 22:00:00', damage=999)
        cut = whole[:whole.index(b'personal') - 40]           # the results block not all written yet
        self.put('copying.wotreplay', cut, 1800000000)
        work = self.scan()
        files = dict((f['file'], f) for f in work.value['files'])
        self.assertNotIn('results', files['copying.wotreplay'], 'no result invented')
        self.reads()
        self.put('copying.wotreplay', whole, 1800000050)
        work = self.scan()
        self.assertEqual(set(self.reads()), set(['copying.wotreplay']), 'read again once it changed')
        files = dict((f['file'], f) for f in work.value['files'])
        self.assertEqual(files['copying.wotreplay']['results']['damageDealt'], 999)
        # a file that cannot be opened now: listed nowhere, cached never
        real = RF.entry_of
        RF.entry_of = lambda path, *a: (None, RF.UNREADABLE + 'in use') if path.endswith('busy.wotreplay') else real(path, *a)
        try:
            self.put('busy.wotreplay', whole, 1800000100)
            self.scan()
            self.assertNotIn('busy.wotreplay', RF.read_cache(self.cfg))
        finally:
            RF.entry_of = real
        self.reads()
        work = self.scan()
        self.assertEqual(self.reads(), ['busy.wotreplay'] * 2, 'tried again')
        self.assertIn('busy.wotreplay', RF.read_cache(self.cfg))

    def test_results_unreadable_not_final(self):
        """The header read, the results block's open refused (the file taken in use between the two): no entry without
        results is kept as final - not cached, read again whole on the next pass."""
        whole = replay('06.12.2026 22:00:00', damage=888)
        self.put('locked.wotreplay', whole, 1800000000)
        count, opens = self.count, []

        def refuse(path, *a, **k):      # replay_files' own open: the results block (the header is replay_library's)
            if str(path).endswith('locked.wotreplay'):
                opens.append(1)
                raise IOError(13, 'in use')
            return count(path, *a, **k)
        RF.open = refuse
        try: work = self.scan()
        finally: RF.open = count
        self.assertEqual((len(opens), self.count.reads), (1, ['locked.wotreplay']), 'the header read, the results refused')
        self.assertNotIn('locked.wotreplay', RF.read_cache(self.cfg), 'not cached without its results')
        self.assertNotIn('locked.wotreplay', [f['file'] for f in work.value['files']])
        self.reads()
        work = self.scan()
        self.assertEqual(self.reads(), ['locked.wotreplay'] * 2, 'read again, header and results')
        files = dict((f['file'], f) for f in work.value['files'])
        self.assertEqual(files['locked.wotreplay']['results']['damageDealt'], 888)

    def test_folder_not_listed_keeps_last(self):
        self.fill(3)
        good = self.scan().value
        cache = RF.read_cache(self.cfg)
        shutil.rmtree(self.replays)     # the folder not there (a drive away, access denied)
        work = self.scan()
        self.assertTrue(work.failed)
        self.assertEqual(RF.read_cache(self.cfg), cache, 'the cache not emptied')
        self.assertEqual(work.value['files'], good['files'], 'the last list kept')


if __name__ == '__main__':
    unittest.main()
