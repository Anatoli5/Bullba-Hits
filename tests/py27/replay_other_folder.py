# -*- coding: utf-8 -*-
"""Bullba Replays' other folder of replays in the game (21.12.2026, BACKLOG 209) under the client's own Python 2.7:
the program's file read and its `use=` line written (replay_folders), the other folder - a non-ASCII name - scanned
alone into its own cache and data file (Exporter.run_other_files_job), the playback job's file found there
(Exporter.replay_file). Temporary folders only; the game folder is not touched.

    python tests/py27/run27.py tests/py27/replay_other_folder.py

Verdict through BULLBA_PY27_RESULT (see run27.py).
"""
import io
import json
import os
import shutil
import struct
import sys
import tempfile
import traceback

REPO = os.environ.get('BULLBA_REPO') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RESULT = os.environ.get('BULLBA_PY27_RESULT')
sys.path.insert(0, os.path.join(REPO, 'mod'))
sys.dont_write_bytecode = True

from local_armor_inspector import exporter, replay_files, replay_folders
import logging
LOGGED = []


class Keep(logging.Handler):
    def emit(self, record): LOGGED.append(self.format(record))


logging.getLogger('local.armor_inspector').addHandler(Keep())
logging.getLogger('local.armor_inspector').setLevel(logging.INFO)


def replay(when):
    block = {'dateTime': when, 'playerName': 'Player', 'playerID': 7, 'mapName': '05_prohorovka', 'mapDisplayName': 'Prokhorovka',
             'gameplayID': 'ctf', 'battleType': 1, 'playerVehicle': 'ussr-R04_T-34',
             'vehicles': {'1': {'vehicleType': 'ussr:R04_T-34', 'team': 1, 'maxHealth': 900, 'name': 'Player'}}}
    parts = [json.dumps(block).encode('utf-8'), json.dumps([{'arenaUniqueID': 5, 'common': {}, 'personal': {}, 'players': {}}, {}]).encode('utf-8')]
    out = struct.pack('<II', 0x11343212, len(parts))
    for p in parts: out += struct.pack('<I', len(p)) + p
    return out + struct.pack('<II', 16, 16) + b'\0' * 16


class Stub(object):
    def __init__(self, cfg, game, remembered):
        self.folder, self.game, self.version = cfg, game, 'v'
        self.replays_folder = os.path.join(game, 'replays')
        self.replay_folders_file = remembered
        self.other_files_work = None
        self.notes = []
    def notify_page(self, note): self.notes.append(note)
    def battle_stop(self): return False
    def replay_folders_path(self): return exporter.Exporter.replay_folders_path.__func__(self)
    def run(self):
        while exporter.Exporter.run_other_files_job.__func__(self): pass
    def replay_file(self, fid): return exporter.Exporter.replay_file.__func__(self, fid)


def check():
    checks = []
    ok = lambda name, value, detail='': checks.append((name, bool(value), detail))
    root = tempfile.mkdtemp().decode(sys.getfilesystemencoding())
    try:
        game, cfg = os.path.join(root, u'game'), os.path.join(root, u'cfg')
        other = os.path.join(root, u'\u0417\u0430\u0433\u0440\u0443\u0437\u043a\u0438')   # a Russian 'Downloads'
        home = os.path.join(root, u'local', u'Bullba Hits')
        for d in (os.path.join(game, u'replays'), os.path.join(cfg, u'data'), other, home): os.makedirs(d)
        remembered = replay_folders.path_of(os.path.join(root, u'local'))
        with io.open(os.path.join(other, u'\u0431\u043e\u0439.wotreplay'), 'wb') as h: h.write(replay('02.12.2026 11:00:00'))
        stub = Stub(cfg, game, remembered)
        stub.run()
        data = os.path.join(cfg, u'data', u'replay-files-other.js')
        text = io.open(data, encoding='utf-8').read()
        value = json.loads(text[text.index('['):text.rindex(']') + 1])[1]
        ok('no folder: the page told so', value['files'] == [] and value['source']['path'] is None, value)
        # the program's own writing
        with io.open(remembered, 'wb') as h: h.write((u'use=game\r\nother=%s\r\n' % other).encode('utf-8'))
        s = replay_folders.set_use('other', remembered)
        ok('the switch: use=other, the folder kept', s['use'] == 'other' and s['path'] == other and s['name'] == os.path.basename(other), s)
        ok('the file as the program writes it', io.open(remembered, 'rb').read() == (u'use=other\r\nother=%s\r\n' % other).encode('utf-8'))
        stub.run()
        text = io.open(data, encoding='utf-8').read()
        value = json.loads(text[text.index('['):text.rindex(']') + 1])[1]
        files = value['files']
        ok('the other folder listed, only read', len(files) == 1 and files[0]['aside'] and not files[0]['kept'] and files[0]['file'] == u'\u0431\u043e\u0439.wotreplay', files)
        found = stub.replay_file(files[0]['id']) if files else None
        ok('the playback job finds its file there', found and found[0] == os.path.join(other, u'\u0431\u043e\u0439.wotreplay'), found)
        ok('nothing copied into the game\'s replays', os.listdir(os.path.join(game, u'replays')) == [])
    finally:
        shutil.rmtree(root, ignore_errors=True)
    return checks


def finish(lines, code):
    text = 'exit %d\n%s\n' % (code, '\n'.join(lines))
    if RESULT:
        with open(RESULT, 'wb') as stream: stream.write(text.encode('utf-8') if not isinstance(text, bytes) else text)
    else:
        sys.stdout.write(text)
    return code


def main():
    try:
        checks = check()
    except Exception:
        return finish(['FAIL [run] the script crashed:\n' + traceback.format_exc()], 1)
    failed = [c for c in checks if not c[1]]
    lines = ['replay_other_folder: %d checks, %d failed' % (len(checks), len(failed))]
    lines += ['FAIL %s -- %r' % (name, detail) for name, _, detail in failed]
    if failed: lines += ['log: ' + l for l in LOGGED]
    return finish(lines, 1 if failed else 0)


if __name__ == '__main__':
    main()
