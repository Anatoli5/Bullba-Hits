"""The removed game modes through the exporter (18.12.2026, brief section 5) under the client's own Python 2.7 - the same
flow as tests/test_mode_retirement_flow.py on a temporary folder: setup's judgement once and its one hangar message (none
on a second start), 'later' / 'keep' move nothing, 'move' runs the sliced job (rolling replay, archived battles' files, the
prepared maps no surviving mode uses - the raw set, the store's arena document and the pack only it names), a file that
does not move leaves 'partial' and the retry takes it alone; the page's lists and the opening's log line with the page's
own text ('; page: ...'). Nothing of the owner's is read or moved.

    python tests/py27/run27.py tests/py27/mode_retirement.py

Verdict through BULLBA_PY27_RESULT (see run27.py).
"""
import json
import logging
import os
import shutil
import sys
import tempfile
import time
import traceback

REPO = os.environ.get('BULLBA_REPO') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RESULT = os.environ.get('BULLBA_PY27_RESULT')
sys.path.insert(0, os.path.join(REPO, 'mod'))
sys.dont_write_bytecode = True

from local_armor_inspector import battle_store as B, hit_archive as H, mode_retirement as M  # noqa: E402
from local_armor_inspector import replay_files as RF, replay_library as RL, presentation as P  # noqa: E402,F401
from local_armor_inspector.exporter import Exporter, read_data_file  # noqa: E402

EVT, SH, RANDOM = 120, 29, 1
PAIR = ('v.1 #1~aaaa', 'v.2 #2~bbbb')
KEY = M.key_of(PAIR)
checks = []


def check(group, name, ok, detail=''):
    checks.append((group, name, bool(ok), detail))


def put(path, data=b'x' * 100):
    if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
    with open(path, 'wb') as handle: handle.write(data)


def client(arenas, roots=(), spaces=()):
    sources = [('pkg:scripts.pkg', dict(('scripts/arena_defs/%s.xml' % a, (1, 10)) for a in arenas))]
    for root in roots: sources.append(('pkg:%s.pkg' % root, {'%s/scripts/client/x.pyc' % root: (3, 10)}))
    for a in spaces: sources.append(('pkg:%s.pkg' % a, {'spaces/%s/space.bin' % a: (4, 10)}))
    return sources


FILLER = ['a%d' % i for i in range(1, 9)]
OLD = client(['evt_map2', 'base_map', 'plain'] + FILLER, ['evt'], ['evt_map2', 'base_map', 'plain'])
NEW = client(['base_map', 'plain'] + FILLER, [], ['base_map', 'plain'])


class Snapshot(object):
    failed, missing, sources = set(), set(), NEW

    def file_name(self, identity): return identity

    def path(self, name): return name

    def load(self, path): return ('id', OLD) if path == PAIR[0] else (None, None)


class Lines(logging.Handler):
    def __init__(self):
        logging.Handler.__init__(self)
        self.lines = []

    def emit(self, record): self.lines.append((record.levelno, record.getMessage()))


def stage(root):
    game = os.path.join(root, 'game')
    cfg = os.path.join(game, 'mods', 'configs', 'local.armor_inspector')
    replays = os.path.join(game, 'replays')
    os.makedirs(replays)
    put(os.path.join(cfg, 'data', 'client', 'versions.json'), json.dumps({'format': 1, 'current': PAIR[1], 'order': list(PAIR)}).encode())
    modes = {'E1-1': (EVT, 'evt_map2'), 'E2-1': (EVT, 'evt_map2'), 'S1-1': (SH, 'base_map'), 'R1-1': (RANDOM, 'plain')}
    for name, (bonus, geometry) in modes.items():
        for path in B.battle_files(cfg, name, every=True):
            if '.wotstream' not in path: put(path)
        put(os.path.join(cfg, 'battles', name + '.jsonl'), (json.dumps({'type': 'battle', 'id': name, 'mode': {
            'bonusType': bonus, 'bonusTypeName': 'EVT_FUN' if bonus == EVT else 'X', 'geometryName': geometry}}) + '\n').encode())
    for arena in ('evt_map2', 'base_map'): put(os.path.join(cfg, 'mapraw', arena, 'manifest.js'), b'm' * 1000)
    put(os.path.join(cfg, 'mapstore', 'maps', 'evt_map2.js'), b'MapStore.map({"arena":"evt_map2","packs":{"p1":{},"p2":{}}});\n')
    put(os.path.join(cfg, 'mapstore', 'maps', 'base_map.js'), b'MapStore.map({"arena":"base_map","packs":{"p2":{}}});\n')
    put(os.path.join(cfg, 'mapstore', 'packs', 'p1.js'), b'1' * 5000)
    put(os.path.join(cfg, 'mapstore', 'packs', 'p2.js'), b'2' * 7000)
    rolling = 'bh_20261212_0031_evt_map2.wotreplay'
    for f in (rolling, 'my_evt.wotreplay'): put(os.path.join(replays, f), b'r' * 1000)
    library = RL.Library(replays, cfg)
    state = library.read()
    state['battles'] = {'E1-1': {'file': rolling, 'state': 'rolling', 'at': 1.0}}
    library.write(state)
    RL.take_changes()
    RF.write_cache(cfg, {rolling: {'entry': {'file': rolling, 'battleType': EVT, 'map': 'evt_map2'}},
                         'my_evt.wotreplay': {'entry': {'file': 'my_evt.wotreplay', 'battleType': EVT, 'map': 'evt_map2'}}})
    archive = H.Archive(os.path.join(cfg, 'archive'))
    for name in modes: archive.add_battle({'id': name, 'arenaId': None, 'hits': []})
    archive.save()
    return game, cfg, replays, rolling, modes


def start(root, game, cfg, modes):
    exporter = Exporter(game, cfg, 'version\n', os.path.join(root, 'unused.wotmod'))
    exporter.client_state = Snapshot()
    for name, (bonus, _) in modes.items():
        exporter.summaries[name] = {'id': name, 'startedAt': 1.0, 'hits': 1, 'battleType': bonus}   # an old row: no names
        exporter.published[name] = {'stamp': 's', 'refs': set(), 'summary': {'id': name}}
    exporter.write_index()
    exporter.write_published()
    return exporter


def group(cfg):
    return [g for g in M.read(cfg)['transitions'][KEY]['groups'] if g['key'] == str(EVT)][0]


def run(exporter, cfg):
    payload = exporter.job_index[('retire', '%s|%s' % (KEY, EVT))][3]
    steps = 0
    while exporter.run_retire_job(payload) and steps < 200: steps += 1
    exporter.jobs = [j for j in exporter.jobs if j[2] != 'retire']
    exporter.job_index.pop(('retire', '%s|%s' % (KEY, EVT)), None)


def flow(root):
    game, cfg, replays, rolling, modes = stage(root)
    exporter = start(root, game, cfg, modes)
    check('judge', 'None before setup has looked', exporter.take_hangar_message() is None)
    exporter.mode_review()
    text = exporter.take_hangar_message()
    check('judge', 'one hangar message naming the mode and where to answer',
          'Evt Fun' in (text or '') and 'Bullba Replays > Settings' in (text or ''), repr(text))
    check('judge', 'once', exporter.take_hangar_message() == '')
    g = group(cfg)
    check('judge', 'removed, pending; old rows took their names and map from the header',
          (g['verdict'], g['status'], g['counts']['battles']) == ('removed', 'pending', 2), repr(g))
    again = start(root, game, cfg, modes)
    judged = M.read(cfg)['transitions'][KEY]['judged']
    again.mode_review()
    check('again', 'a second start judges nothing and says nothing',
          again.take_hangar_message() is None and M.read(cfg)['transitions'][KEY]['judged'] == judged)
    answer = lambda a: exporter.replay_library_command({'action': 'retire', 'transition': KEY, 'group': str(EVT), 'answer': a})
    answer('later')
    answer('keep')
    check('answer', 'later then keep: kept, nothing queued, the replay in place',
          group(cfg)['status'] == 'kept' and ('retire', '%s|%s' % (KEY, EVT)) not in exporter.job_index
          and os.path.isfile(os.path.join(replays, rolling)))
    locked = os.path.join(cfg, 'data', 'battles', 'E2-1.js')
    real = B.recycle

    def refuse(c, path, base=None, under=None):
        if os.path.abspath(path) == os.path.abspath(locked): raise OSError(13, 'in use')
        return real(c, path, base, under)
    answer('move')
    B.recycle = refuse
    try: run(exporter, cfg)
    finally: B.recycle = real
    g = group(cfg)
    check('move', 'a file in use: partial with its path', (g['status'], g['failed']) == ('partial', [locked]), repr(g))
    answer('move')
    run(exporter, cfg)
    recycle = os.path.join(cfg, 'recycle')
    check('move', 'the retry: done', group(cfg)['status'] == 'done' and not os.path.exists(locked))
    check('move', 'the rolling replay to recycle/game-replays, the own one stays',
          os.path.isfile(os.path.join(recycle, 'game-replays', rolling)) and os.path.isfile(os.path.join(replays, 'my_evt.wotreplay')))
    check('maps', 'evt_map2: its raw set, store document and own pack moved; the shared pack and base_map stay',
          os.path.isdir(os.path.join(recycle, 'mapraw', 'evt_map2'))
          and os.path.isfile(os.path.join(recycle, 'mapstore', 'maps', 'evt_map2.js'))
          and os.path.isfile(os.path.join(recycle, 'mapstore', 'packs', 'p1.js'))
          and os.path.isfile(os.path.join(cfg, 'mapstore', 'packs', 'p2.js'))
          and os.path.isdir(os.path.join(cfg, 'mapraw', 'base_map')))
    index = read_data_file(os.path.join(cfg, 'data', 'index.js'))
    check('lists', 'the index names no moved battle', set(r['id'] for r in index['battles']) == set(['S1-1', 'R1-1']), repr(index))
    check('lists', 'the replay list and the battle files queued after it',
          ('replayfiles', '') in exporter.job_index and ('battlefiles', '') in exporter.job_index)
    check('archive', 'the hit archive keeps every battle', len(H.Archive(os.path.join(cfg, 'archive')).battle_ids) == 4)


def opening_line(lines):
    stand = Exporter.__new__(Exporter)
    stand.folder, stand.session_started = '/no-such', 0.0
    base = {'battleId': 'b1', 'map': '05_prohorovka', 'mapFrom': 'built', 'battleFrom': 'replay', 'webgl': True}
    Exporter.playback_report(stand, dict(base, line=u'opening 61.2 s:\nfile 0.8 s' + u'x' * 4000))
    text = lines.lines[-1][1]
    check('opening', "the page's line rides as '; page: ...', newlines as spaces, at most 3000 characters",
          u'map raw files none; page: opening 61.2 s: file 0.8 s' in text and len(text.split('; page: ')[1]) == 3000, text[:200])


def main():
    lines = Lines()
    log = logging.getLogger('local.armor_inspector')
    log.addHandler(lines)
    log.setLevel(logging.INFO)
    root = tempfile.mkdtemp(prefix='bullba-mode-retirement-')
    started = time.time()
    try:
        try:
            flow(root)
            opening_line(lines)
        except Exception:
            return finish(['FAIL [run] the script crashed:\n' + traceback.format_exc()], 1)
        errors = [m for level, m in lines.lines if level >= logging.ERROR]
        check('log', 'no ERROR logged', not errors, repr(errors[:3]))
    finally:
        log.removeHandler(lines)
        shutil.rmtree(root, True)
    failed = [c for c in checks if not c[2]]
    out = ['mode_retirement: %d checks, %d failed (%.1f s)' % (len(checks), len(failed), time.time() - started)]
    out += ['FAIL [%s] %s -- %s' % (g, n, d) for g, n, _, d in failed]
    return finish(out, 1 if failed else 0)


def finish(lines, code):
    text = 'exit %d\n%s\n' % (code, '\n'.join(lines))
    if RESULT:
        with open(RESULT, 'wb') as stream: stream.write(text.encode('utf-8') if not isinstance(text, bytes) else text)
    else:
        sys.stdout.write(text)
    return code


if __name__ == '__main__':
    main()
