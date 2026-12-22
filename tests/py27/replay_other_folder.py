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
    def write_browse(self, answer): exporter.Exporter.write_browse.__func__(self, answer)
    def queue_job(self, priority, kind, payload):
        self.job = [priority, 9, kind, payload]
        return self.job
    def look(self, **payload):
        self.serial = getattr(self, 'serial', 0) + 1
        exporter.Exporter.request_browse.__func__(self, dict(payload, ask='a%d' % self.serial))
        while not payload.get('take') and exporter.Exporter.run_browse_job.__func__(self, self.job[3]): pass
        text = io.open(os.path.join(self.folder, u'data', u'replay-browse.js'), encoding='utf-8').read()
        return json.loads(text[text.index('['):text.rindex(']') + 1])[1]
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
        # the folder browser: the names of a folder, the counts, the choice (the client's Python: no os.replace, no _ctypes)
        inner = os.path.join(other, u'\u0411\u043e\u0438')
        for d in (inner, os.path.join(other, u'$Recycle.Bin'), os.path.join(other, u'closed')): os.makedirs(d)
        for n in (u'\u0430.wotreplay', u'b.WOTREPLAY', u'c.txt'): io.open(os.path.join(inner, n), 'wb').close()
        real = os.listdir
        def listing(path):
            if path.endswith(u'closed'): raise WindowsError(5, 'denied')
            return real(path)
        os.listdir = listing
        try: got = stub.look(folder=other)
        finally: os.listdir = real
        ok('a folder looked into', [(r['name'], r['replays']) for r in got['rows']] == [(u'closed', -1), (u'\u0411\u043e\u0438', 2)] and got['replays'] == 1 and got['done'], got)
        got = stub.look()
        ok('the usual places (the registry read)', got['rows'][0]['path'].lower() == other.lower() and len(got['rows']) > 2 and any(len(r['path']) == 3 for r in got['rows']) and all(r['replays'] is not None for r in got['rows']), got)
        ok('a network folder refused', stub.look(folder=u'\\\\server\\share')['error'] == replay_folders.W_PATH)
        got = stub.look(folder=inner, take=True)
        where = inner[0].upper() + inner[1:]
        ok('taken: both lines, as the program writes them', got['error'] is None and got['taken']['path'] == where
           and io.open(remembered, 'rb').read() == (u'use=other\r\nother=%s\r\n' % where).encode('utf-8'), got)
        rename = os.rename
        def held(a, b):
            if a.endswith('.tmp'): raise WindowsError(5, 'held')
            return rename(a, b)
        os.rename = held
        try: replay_folders.set_use('game', remembered)
        finally: os.rename = rename
        ok('a failed write leaves the old file whole', not hasattr(os, 'replace') and io.open(remembered, 'rb').read() == (u'use=other\r\nother=%s\r\n' % where).encode('utf-8'))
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
