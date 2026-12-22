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
from unittest.mock import patch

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
    request_browse = E.Exporter.request_browse
    run_browse_job = E.Exporter.run_browse_job
    write_browse = E.Exporter.write_browse

    def __init__(self, cfg, game, remembered):
        self.folder, self.game, self.version = cfg, game, 'v.2.4.2.2 #1020'
        self.replays_folder = os.path.join(game, 'replays')
        self.replay_folders_file = remembered
        self.notes, self.jobs, self.queued = [], [], []
        self.other_files_work = None

    def notify_page(self, note): self.notes.append(note)
    def battle_stop(self): return False
    def queue_replay_files(self, priority=None, whole=False): self.queued.append(('game', whole))
    def queue_job(self, priority, kind, payload):
        self.jobs.append((kind, payload))
        self.job = [priority, 9, kind, payload]
        return self.job

    def look(self, **payload):
        self.request_browse(dict(payload, ask='a%d' % len(self.jobs)))
        if not payload.get('take'):
            while self.run_browse_job(self.job[3]): pass
        return data_value(os.path.join(self.folder, 'data', 'replay-browse.js'))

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


    # ---- the folder browser (21.12, the user on 1.66: no way to change the folder in the game) ----------------------------
    def test_a_folder_is_looked_into_by_names_alone(self):
        for d in (u'\u0411\u043e\u0438', '.git', '$Recycle.Bin', 'AppData', 'SendTo', 'plain'): os.makedirs(os.path.join(self.other, d))
        self.put(os.path.join(self.other, u'\u0411\u043e\u0438'), 'a.wotreplay', b'not even a replay')
        self.put(os.path.join(self.other, u'\u0411\u043e\u0438'), 'B.WOTREPLAY', b'')
        self.put(os.path.join(self.other, u'\u0411\u043e\u0438'), 'secret.txt', b'x')
        self.put(self.other, 'one.wotreplay', b'')
        self.put(self.other, 'temp.wotreplay', b'')
        self.put(self.other, 'note.txt', b'')
        before = sorted(os.walk(self.other))
        stub = Stub(self.cfg, self.game, self.file)
        opened, real = [], io.open
        def spy(path, *a, **k):
            opened.append(str(path)); return real(path, *a, **k)
        with patch('builtins.open', spy), patch.object(RFo.io, 'open', spy): got = stub.look(folder=self.other)
        self.assertEqual([p for p in opened if p.startswith(self.other)], [], 'no file of the folder opened')
        self.assertEqual([(r['name'], r['replays']) for r in got['rows']], [('bullba_hits', 0), ('plain', 0), (u'\u0411\u043e\u0438', 2)])
        self.assertEqual((got['folder'], got['parent'], got['name'], got['replays'], got['done'], got['error']),
                         (self.other, os.path.dirname(self.other), 'Downloads', 1, True, None))
        self.assertNotIn('note.txt', json.dumps(got))
        self.assertEqual(sorted(os.walk(self.other)), before, 'nothing written, renamed or removed')
        self.assertEqual(stub.job[:2], [E.JOB_PAGE, 0], 'before the page\'s other work')

    def test_an_unreadable_folder_is_said_and_breaks_nothing(self):
        for d in ('fine', 'closed'): os.makedirs(os.path.join(self.other, d))
        real = os.listdir
        def listing(path):
            if str(path).endswith('closed'): raise PermissionError(13, 'denied')
            return real(path)
        stub = Stub(self.cfg, self.game, self.file)
        with patch.object(RFo.os, 'listdir', listing):
            rows = dict((r['name'], r['replays']) for r in stub.look(folder=self.other)['rows'])
            self.assertEqual((rows['closed'], rows['fine']), (-1, 0))
            self.assertEqual(stub.look(folder=os.path.join(self.other, 'closed'))['error'], RFo.W_READ)
            self.assertEqual(stub.look(folder=os.path.join(self.other, 'closed'), take=True)['error'], RFo.W_READ)
        self.assertEqual(stub.look(folder=os.path.join(self.other, 'nowhere'))['error'], RFo.W_GONE)
        self.assertFalse(os.path.exists(self.file))

    def test_only_a_local_absolute_folder_is_accepted(self):
        for bad in ('\\\\server\\share', '//server/share', '\\\\?\\C:\\Windows', '\\\\.\\C:', 'C:', 'C:x', 'Downloads', '..\\x', '/x', 'C:\\a:b', 'C:\\a*',
                    'C:\\a\r\nuse=game', 'C:\\' + 'x' * 1200, '', None):
            self.assertIsNone(RFo.local_path(bad), bad)
        self.assertEqual(RFo.local_path('c:/Users/me/../you/'), 'C:\\Users\\you')
        with patch.object(RFo, 'registry', lambda root, key, name: '\\\\nas\\x' if key == 'Network\\Z' else None):
            self.assertIsNone(RFo.local_path('Z:\\replays'), 'a mapped network drive')
            self.assertEqual(RFo.local_path('Y:\\replays'), 'Y:\\replays')
        stub = Stub(self.cfg, self.game, self.file)
        self.assertEqual(stub.look(folder='\\\\server\\share', take=True)['error'], RFo.W_PATH)
        self.assertFalse(os.path.exists(self.file))

    def test_the_usual_places(self):
        self.remember('game', self.other)
        rows = Stub(self.cfg, self.game, self.file).look()['rows']
        self.assertEqual(rows[0]['path'], self.other, 'the folder remembered now first')
        self.assertIn(('The game\'s folder', self.game), [(r['name'], r['path']) for r in rows])
        self.assertEqual(len(set(r['path'].lower() for r in rows)), len(rows), 'each once')

    def test_use_this_folder_writes_both_lines_as_the_program_reads_them(self):
        shutil.rmtree(os.path.dirname(self.home))   # the program never started here
        stub = Stub(self.cfg, self.game, self.file)
        got = stub.look(folder=self.other, take=True)
        self.assertEqual((got['error'], got['taken']), (None, {'use': 'other', 'path': self.other, 'name': 'Downloads', 'missing': False}))
        self.assertEqual(io.open(self.file, 'rb').read(), ('use=other\r\nother=%s\r\n' % self.other).encode('utf-8'))
        self.assertEqual(stub.jobs, [('replayfiles', {'other': True})], 'listed at once')
        self.assertEqual(stub.look(folder=os.path.join(self.game, 'replays'), take=True)['error'], RFo.W_OWN)
        self.assertEqual(RFo.read(self.file)['other'], self.other, 'a refusal changes nothing')

    def test_an_earlier_look_does_not_answer_over_the_choice(self):
        stub = Stub(self.cfg, self.game, self.file)
        stub.request_browse({'ask': 'first', 'folder': self.other})
        queued = stub.job
        stub.request_browse({'ask': 'take', 'folder': self.other, 'take': True})
        self.assertFalse(stub.run_browse_job(queued[3]))
        self.assertEqual(data_value(os.path.join(self.cfg, 'data', 'replay-browse.js'))['ask'], 'take')

    def test_the_remembered_file_is_never_gone_without_the_new_one(self):
        self.remember('game', self.other)
        before = io.open(self.file, 'rb').read()
        real = os.rename
        for broken in ('temp in', 'both'):   # the client's Python has no os.replace: two renames
            def rename(a, b, broken=broken):
                if a.endswith('.tmp') or (broken == 'both' and a == self.file): raise OSError('held')
                return real(a, b)
            replace = os.replace
            del os.replace
            try:
                with patch.object(os, 'rename', rename): self.assertEqual(RFo.set_use('other', self.file)['use'], 'game')
            finally: os.replace = replace
            self.assertEqual(io.open(self.file, 'rb').read(), before, 'the old file stands')
        os.rename(self.file, self.file + '.previous')   # the game gone between the two renames
        self.assertEqual(RFo.read(self.file)['other'], self.other, 'still known')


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
        looks = []
        PC.presentation.set_browse_request(lambda *a: looks.append(a))
        self.addCleanup(PC.presentation.set_browse_request, None)
        with patch.object(PC.presentation, 'notify_page', lambda note: None):
            handler(PC.Command(action='replayBrowse', ask='b1-1'), {})
            handler(PC.Command(action='replayBrowse', ask='b1-2', folder='C:\\x', take=True), {})
            handler(PC.Command(action='replayBrowse', folder='C:\\x', take=True), {})
        self.assertEqual(looks, [('b1-1', None, False), ('b1-2', 'C:\\x', True)])
        schema = PC.presentation.web_handlers()[0].schema
        for name in ('use', 'ask', 'folder', 'take'): self.assertTrue(hasattr(schema, name), name)


if __name__ == '__main__':
    unittest.main()
