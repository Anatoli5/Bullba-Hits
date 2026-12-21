# -*- coding: utf-8 -*-
"""Bullba Replays in the GAME lists one other folder of replays too (21.12.2026, BACKLOG 209; the user asked why the
other folder works in the program and not in the game's window). The mod's part, on temporary folders:
  remembered  the Bullba Hits program's file (replay_folders): read, the `use=` line alone written by the game's
              switch, nothing made when no folder is remembered, a folder that is gone is said so
  scan        the other folder listed alone (no keep folder, no limit marks, no ties to Hits battles), its own cache
              naming its folder; the same name in both folders gives two entries of two ids
  job         data/replay-files-other.js with the folders' state - also with no folder; the playback job's file
              found in the other folder (Exporter.replay_file); the page's 'replayFiles' with `use` reaches the mod
No other player's nickname: the fixture replays are made here.
"""
import io
import json
import os
import shutil
import struct
import tempfile
import unittest

from mod.local_armor_inspector import replay_files as RF
from mod.local_armor_inspector import replay_folders as RFo
from mod.local_armor_inspector import exporter as E

MAGIC = 0x11343212


def replay(when, player='Player', mapname='05_prohorovka', pad=0):
    block = {'dateTime': when, 'playerName': player, 'playerID': 7, 'mapName': mapname, 'mapDisplayName': mapname,
             'gameplayID': 'ctf', 'battleType': 1, 'playerVehicle': 'ussr-R04_T-34',
             'vehicles': {'1': {'vehicleType': 'ussr:R04_T-34', 'team': 1, 'maxHealth': 900, 'name': player}}}
    results = [{'arenaUniqueID': 123, 'common': {'winnerTeam': 1, 'guiType': 1}, 'personal': {'a': {'team': 1}},
                'players': {'1': {'team': 1}}}, {}]
    parts = [json.dumps(block).encode('utf-8'), json.dumps(results).encode('utf-8')]
    out = struct.pack('<II', MAGIC, len(parts))
    for p in parts: out += struct.pack('<I', len(p)) + p
    return out + struct.pack('<II', 16 + pad, 16 + pad) + b'\0' * (16 + pad)


def data_value(path):
    text = io.open(path, encoding='utf-8').read()
    return json.loads(text[text.index('['):text.rindex(']') + 1])[1]


class Stub(object):
    """The parts of Exporter the other folder's job uses."""
    run_other_files_job = E.Exporter.run_other_files_job
    replay_file = E.Exporter.replay_file
    replay_folders_path = E.Exporter.replay_folders_path
    request_replay_files = E.Exporter.request_replay_files

    def __init__(self, cfg, game, remembered):
        self.folder, self.game, self.version = cfg, game, 'v.2.4.2.2 #1020'
        self.replays_folder = os.path.join(game, 'replays')
        self.replay_folders_file = remembered
        self.notes, self.jobs, self.queued = [], [], []
        self.other_files_work = None

    def notify_page(self, note): self.notes.append(note)
    def battle_stop(self): return False
    def queue_replay_files(self, priority=None, whole=False): self.queued.append(('game', whole))
    def queue_job(self, priority, kind, payload): self.jobs.append((kind, payload))

    def run(self):
        while self.run_other_files_job(): pass
        return data_value(os.path.join(self.folder, 'data', RF.DATA_FILE_OTHER + '.js'))


class OtherFolder(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.game = os.path.join(self.root, 'game')
        self.cfg = os.path.join(self.root, 'cfg')
        self.other = os.path.join(self.root, u'Downloads')
        self.home = os.path.join(self.root, 'local', 'Bullba Hits')
        for d in (os.path.join(self.game, 'replays'), os.path.join(self.cfg, 'data'), os.path.join(self.cfg, 'battles'),
                  self.other, os.path.join(self.other, 'bullba_hits'), self.home):
            os.makedirs(d)
        self.file = os.path.join(self.home, 'replays-folder.txt')

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def put(self, folder, name, data):
        with io.open(os.path.join(folder, name), 'wb') as h: h.write(data)

    def remember(self, use, other):
        # the program's own writing (shell/BullbaShell.cs ReplayFolders.Save: UTF-8, CRLF)
        with io.open(self.file, 'wb') as h: h.write(('use=%s\r\nother=%s\r\n' % (use, other or '')).encode('utf-8'))

    # ---- remembered --------------------------------------------------------------------------------------------------
    def test_the_programs_file_is_read_and_only_its_use_line_written(self):
        self.assertEqual(RFo.state(self.file), {'use': 'game', 'path': None, 'name': None, 'missing': False})
        self.assertEqual(RFo.set_use('other', self.file)['use'], 'game')
        self.assertFalse(os.path.exists(self.file), 'no folder remembered: the game makes no file')
        self.remember('other', self.other)
        self.assertEqual(RFo.state(self.file), {'use': 'other', 'path': self.other, 'name': 'Downloads', 'missing': False})
        self.assertEqual(RFo.set_use('game', self.file)['use'], 'game')
        self.assertEqual(RFo.read(self.file), {'use': 'game', 'other': self.other}, 'the other folder kept')
        self.assertEqual(io.open(self.file, 'rb').read(), ('use=game\r\nother=%s\r\n' % self.other).encode('utf-8'))
        shutil.rmtree(self.other)
        s = RFo.state(self.file)
        self.assertTrue(s['missing'] and s['use'] == 'game' and s['path'] == self.other, s)
        self.assertEqual(RFo.path_of(os.path.join(self.root, 'local')), self.file)

    # ---- scan --------------------------------------------------------------------------------------------------------
    def test_the_other_folder_is_listed_alone_and_only_read(self):
        self.put(os.path.join(self.game, 'replays'), 'same name.wotreplay', replay('01.12.2026 10:00:00'))
        self.put(self.other, 'same name.wotreplay', replay('02.12.2026 11:00:00'))
        self.put(self.other, 'bh_20261203_1200_ussr-R04_T-34_05_prohorovka.wotreplay', replay('03.12.2026 12:00:00'))
        self.put(os.path.join(self.other, 'bullba_hits'), 'inner.wotreplay', replay('04.12.2026 13:00:00'))
        # a Hits battle on that arena: a file of the game's folder would be tied to it, one of the other folder never
        io.open(os.path.join(self.cfg, 'battles', '123-abc.jsonl'), 'wb').close()
        game = RF.Scan(self.cfg, os.path.join(self.game, 'replays'), None, 'v')
        for _ in game.steps(): pass
        self.remember('other', self.other)
        stub = Stub(self.cfg, self.game, self.file)
        value = stub.run()
        names = sorted(f['file'] for f in value['files'])
        self.assertEqual(names, ['bh_20261203_1200_ussr-R04_T-34_05_prohorovka.wotreplay', 'same name.wotreplay'], 'no keep folder')
        self.assertTrue(value['aside'] and all(f['aside'] and not f['kept'] and not f['mark'] and 'battle' not in f for f in value['files']), value['files'])
        self.assertEqual(value['source'], {'use': 'other', 'path': self.other, 'name': 'Downloads', 'missing': False})
        ids_other = set(f['id'] for f in value['files'])
        self.assertTrue(game.value['files'][0].get('battle'), 'the game\'s file is tied as before')
        self.assertFalse(ids_other & set(f['id'] for f in game.value['files']), 'the same name in both folders: two entries')
        cache = json.loads(io.open(RF.cache_path(self.cfg, True), encoding='utf-8').read())
        self.assertEqual(cache['folder'], self.other)
        self.assertEqual(len(json.loads(io.open(RF.cache_path(self.cfg), encoding='utf-8').read())['files']), 1, 'the game\'s cache untouched')
        self.assertEqual(sorted(os.listdir(self.other)), ['bh_20261203_1200_ussr-R04_T-34_05_prohorovka.wotreplay', 'bullba_hits', 'same name.wotreplay'], 'nothing renamed or added')
        self.assertEqual(os.listdir(os.path.join(self.game, 'replays')), ['same name.wotreplay'], 'nothing copied into the game\'s replays')
        # the playback job's file: the other folder's when the game's list has no such id
        oid = [f['id'] for f in value['files'] if f['file'] == 'same name.wotreplay'][0]
        path, item = stub.replay_file(oid)
        self.assertEqual(path, os.path.join(self.other, 'same name.wotreplay'))
        gid = game.value['files'][0]['id']
        self.assertEqual(stub.replay_file(gid)[0], os.path.join(self.game, 'replays', 'same name.wotreplay'))
        self.assertIsNone(stub.replay_file('f-0000000000000000'))
        # another folder chosen in the program: the old folder's cache is not taken for it
        third = os.path.join(self.root, 'third')
        os.makedirs(third)
        self.remember('other', third)
        value = stub.run()
        self.assertEqual((value['files'], value['source']['name']), ([], 'third'))
        self.assertIsNone(stub.replay_file(oid), 'a file of a folder no longer chosen is not found')

    def test_no_folder_or_a_gone_one_still_tells_the_page(self):
        stub = Stub(self.cfg, self.game, self.file)
        value = stub.run()
        self.assertEqual((value['files'], value['source']['path'], value['aside']), ([], None, True))
        self.remember('other', os.path.join(self.root, 'gone'))
        value = stub.run()
        self.assertTrue(value['source']['missing'] and value['source']['use'] == 'game', value['source'])
        self.assertEqual(stub.notes[-1], {'kind': 'files', 'state': 'ready', 'other': True})

    def test_the_switch_in_the_game_writes_the_programs_file_and_lists_both(self):
        self.remember('game', self.other)
        stub = Stub(self.cfg, self.game, self.file)
        stub.request_replay_files({'use': 'other'})
        self.assertEqual(RFo.read(self.file)['use'], 'other')
        self.assertEqual((stub.queued, stub.jobs), ([('game', True)], [('replayfiles', {'other': True})]))
        self.assertEqual(E.job_key('replayfiles', {'other': True}), ('replayfiles', 'other'))
        self.assertEqual(E.job_key('replayfiles', {'whole': True}), ('replayfiles', ''))
        stub.request_replay_files({'use': 'C:/Windows'})   # a word, never a path
        self.assertEqual(RFo.read(self.file), {'use': 'other', 'other': self.other})


class PageCommand(unittest.TestCase):
    def test_replay_files_with_use_reaches_the_mod_as_a_word(self):
        from unittest.mock import patch
        # the client API's stand-in, as the same module pytest loads (rootdir-less import: tests/ on sys.path)
        import sys, importlib
        here = os.path.dirname(os.path.abspath(__file__))
        if here not in sys.path: sys.path.insert(0, here)
        PC = sys.modules.get('test_page_channel') or importlib.import_module('test_page_channel')
        got = []
        PC.presentation.set_files_request(lambda use=None: got.append(use))
        self.addCleanup(PC.presentation.set_files_request, None)
        handler = PC.presentation.web_handlers()[0].handler
        with patch.object(PC.presentation, 'notify_page', lambda note: None):
            handler(PC.Command(action='replayFiles'), {})
            handler(PC.Command(action='replayFiles', use='other'), {})
            handler(PC.Command(action='replayFiles', use='D:/somewhere'), {})
        self.assertEqual(got, [None, 'other', None])
        schema = PC.presentation.web_handlers()[0].schema
        self.assertTrue(hasattr(schema, 'use'))


if __name__ == '__main__':
    unittest.main()
