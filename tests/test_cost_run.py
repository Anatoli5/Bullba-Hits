"""mod/local_armor_inspector/cost_run.py: the game's own frames during the replay player's cost run (23.12.2026, BACKLOG 244),
its log line and the file the page reads.

    python -m pytest tests/test_cost_run.py
"""
import logging
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'mod'))
from local_armor_inspector import cost_run, exporter  # noqa: E402

ROW = {'kind': 'cost', 'step': 'row', 'run': 'r1', 'map': '34_redshire', 'name': 'no shadows', 'full': True, 'pageFps': 60.0, 'pageP50': 16.7,
       'pageP95': 17.1, 'pageMax': 33.4, 'pics': 60.0, 'gpuShadows': 0, 'gpuView': 3.21, 'doneP50': 12.0, 'doneP95': 40.0, 'jsP50': 4.0, 'jsP95': 6.0,
       'stepP50': 2.0, 'stepP95': 3.0, 'w': 2560, 'h': 1440, 'tris': 1200000, 'calls': 900, 'vehicles': 12}


class Game(object):
    """The game's thread: its clock and the callbacks of its next frame."""
    def __init__(self):
        self.now, self.next, self.rows, self.battle = 100.0, [], [], False
        self.run = cost_run.FrameRun(self.next.append, self.rows.append, lambda: self.battle, lambda: self.now)

    def frame(self, seconds):
        self.now += seconds
        due, self.next[:] = list(self.next), []
        for fn in due: fn()

    def word(self, step, phase=0, **more): self.run.word(dict({'kind': 'cost', 'run': 'r1', 'step': step, 'phase': phase}, **more))


class FrameRun(unittest.TestCase):
    def test_frames_of_each_phase(self):
        game = Game()
        game.word('begin', 0)
        for i in range(21): game.frame(.1 if i == 10 else .02)
        game.word('end', 0)
        game.frame(.5)      # between two phases: nobody's
        game.word('begin', 1)
        for _ in range(11): game.frame(.01)
        game.word('end', 1)
        game.word('row', 0)
        game.word('row', 1, last=True)
        self.assertEqual(game.rows[0]['game'], {'fps': round(20 / .48, 2), 'p50': 20.0, 'p95': 100.0, 'longest': 100.0, 'common': [[20, 19], [100, 1]]})
        self.assertEqual(game.rows[1]['game']['fps'], 100.0)
        self.assertEqual([i for i, _ in game.rows[1]['games']], [0, 1])
        game.frame(.01)
        self.assertEqual(game.next, [], 'the last row ends the chain')

    def test_one_chain(self):
        game = Game()
        game.word('begin', 0)
        game.word('end', 0)
        game.word('begin', 1)
        self.assertEqual(len(game.next), 1)
        game.run.stop('the window closed')
        game.word('begin', 0, run='r2')
        self.assertEqual(len(game.next), 1, 'a new run takes over the chain still out')

    def test_guards(self):
        for end in ('silence', 'battle', 'stop'):
            game = Game()
            game.word('begin', 0)
            with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
                if end == 'silence': game.frame(cost_run.SILENCE + .1)
                elif end == 'battle':
                    game.battle = True
                    game.frame(.02)
                else:
                    game.word('stop', why='stopped')
                    game.frame(.02)
            self.assertIn('ended early', logs.records[0].getMessage())
            self.assertEqual(game.next, [], end)
            game.word('row', 0, last=True)
            self.assertEqual(game.rows, [], end + ': nothing of an ended run goes on')
        game.battle = True
        game.word('begin', 0, run='r3')
        self.assertEqual(game.next, [])

    def test_odd_words(self):
        game = Game()
        for phase in (None, True, 'x', -1, 1000): game.word('begin', phase)
        game.word('begin', 0, run=None)
        self.assertEqual(game.next, [])


class Live(unittest.TestCase):
    """The cost readout's running figures on the same counter."""
    def test_a_span_ends_at_each_word_and_the_next_begins(self):
        game = Game()
        game.word('live', n=0)
        for _ in range(151): game.frame(.02)
        game.word('live', n=1, tris=5)
        for _ in range(100): game.frame(.03)
        game.word('live', n=2)
        self.assertEqual([(r['n'], r['game']['fps'], r['game']['longest']) for r in game.rows], [(1, 50.0, 20.0), (2, 33.33, 30.0)])
        self.assertEqual(game.rows[0]['tris'], 5)
        self.assertEqual(len(game.next), 1, 'one chain')
        with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs: game.word('stop', why='the readout rests')
        self.assertEqual(logs.records[0].getMessage(), 'Playback cost live ended: the page: the readout rests')
        game.frame(.02)
        self.assertEqual(game.next, [], 'and the chain ends')

    def test_never_beside_a_measured_run(self):
        game = Game()
        game.word('live', run='v1')
        game.word('begin', 0)
        for _ in range(11): game.frame(.01)
        game.word('live', run='v1', n=1)
        game.word('live', run='v2')
        game.word('stop', run='v1')
        self.assertEqual(game.rows, [])
        game.word('end', 0)
        game.word('row', 0, last=True)
        self.assertEqual((len(game.rows), game.rows[0]['game']['fps']), (1, 100.0))
        game.word('live', run='v2')
        self.assertEqual(len(game.next), 1, 'the readout begins again after it, on the same chain')

    def test_silence_and_a_battle_end_it(self):
        for end in ('silence', 'battle'):
            game = Game()
            game.word('live')
            with self.assertLogs('local.armor_inspector', level=logging.INFO):
                game.battle = end == 'battle'
                game.frame(.02 if game.battle else cost_run.SILENCE + .1)
            self.assertEqual(game.next, [], end)
        game.battle = True
        game.word('live')
        self.assertEqual(game.next, [], 'none begins in a battle')

    def test_line_and_file(self):
        with tempfile.TemporaryDirectory() as folder:
            stand = type('Stand', (), {'folder': folder})()
            game = {'fps': 44.0, 'p50': 24.0, 'p95': 40.0, 'longest': 61.5, 'common': [[25, 70], [17, 40]]}
            row = {'kind': 'cost', 'step': 'live', 'run': 'v1', 'n': 4, 'map': '34_redshire', 'full': True, 'pageFps': 60.0, 'pics': 40.0, 'w': 1920, 'h': 1080,
                   'pageW': 2560, 'pageH': 1440, 'picture': 75, 'rate': 40, 'x': -10.5, 'y': 30.0, 'z': 200.25, 'dist': 35.0, 'yaw': -90.0, 'pitch': -12.5,
                   'tris': 1200000, 'calls': 900, 'vehicles': 12, 'moves': 60, 'moveP50': 16.7, 'moveP95': 33.0, 'moveMax': 51.0, 'game': game}
            with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
                exporter.Exporter.playback_report(stand, row)
                exporter.Exporter.playback_report(stand, dict(row, game=None, moves=0, dist=None, full=False))
            self.assertEqual(logs.records[0].getMessage(),
                             'Playback cost live on 34_redshire: game 44.0 frames/s (p50/p95/longest 24.0/40.0/61.5 ms; most often 25 ms x70, 17 ms x40), '
                             'page 60.0 frames/s, pictures 40.0/s; 1920x1080 of 2560x1440, picture size 75 %, 40 pictures/s chosen, full screen; '
                             'camera -10.5/30.0/200.2, distance 35.0 m, yaw/pitch -90.0/-12.5; 1200000 triangles, 900 draw calls, 12 vehicles in sight; '
                             'pointer 60 intervals in drags (p50/p95/longest 16.7/33.0/51.0 ms)')
            self.assertIn('game frames not counted', logs.records[1].getMessage())
            self.assertIn('distance - m', logs.records[1].getMessage())
            self.assertIn('window; camera', logs.records[1].getMessage())
            self.assertTrue(logs.records[1].getMessage().endswith('pointer not dragged'))
            self.assertEqual(exporter.read_data_file(str(Path(folder) / 'data' / 'cost-live.js')), {'run': 'v1', 'n': 4, 'game': None, 'front': None})
            self.assertFalse((Path(folder) / 'data' / 'cost-run.js').exists())


    def test_the_automatic_rates_spans_are_quiet_and_each_change_is_a_line(self):
        game = Game()
        with self.assertNoLogs('local.armor_inspector', level=logging.INFO):
            game.word('live', n=0, quiet=True)
            for _ in range(75): game.frame(.02)
            game.word('live', n=1, quiet=True)
            game.word('stop', why='the readout rests')
            game.frame(.02)
        self.assertEqual((len(game.rows), game.rows[0]['game']['fps'], game.next), (1, 50.0, []))
        game.word('rate', **{'from': 40, 'to': 60, 'why': 'the game has room', 'fps': 91.26, 'w': 2560, 'h': 1440, 'full': True})
        with tempfile.TemporaryDirectory() as folder:
            stand = type('Stand', (), {'folder': folder})()
            with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
                for row in game.rows: exporter.Exporter.playback_report(stand, row)
            self.assertEqual([r.getMessage() for r in logs.records],
                             ['Playback picture rate (auto): 40 -> 60 a second: the game has room; game 91.3 frames/s; 2560x1440, full screen'])
            self.assertEqual(exporter.read_data_file(str(Path(folder) / 'data' / 'cost-live.js'))['game']['fps'], 50.0, 'the page gets its answer')
        self.assertIn(', 40 pictures/s by auto, full screen, the game not in front; camera', cost_run.live_line({'rate': 40, 'auto': True, 'full': True, 'front': False}))

    def test_whether_the_game_was_in_front(self):
        game, front = Game(), [True]
        game.run.front = lambda: front[0]
        def span(n, *seen):
            for value in seen:
                front[0] = value
                game.frame(.02)
            game.word('live', n=n)
            return game.rows[-1]['front'] if game.rows else None
        span(0)
        self.assertEqual([span(1, True, True), span(2, True, False, True), span(3, True, True), span(4, None, None)], [True, False, True, None],
                         'a span with a moment behind another window is one behind')


class Report(unittest.TestCase):
    def test_line_and_file(self):
        with tempfile.TemporaryDirectory() as folder:
            stand = type('Stand', (), {'folder': folder})()
            game = {'fps': 31.25, 'p50': 32.0, 'p95': 40.0, 'longest': 80.5, 'common': [[33, 40], [25, 9]]}
            with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
                exporter.Exporter.playback_report(stand, dict(ROW, game=game))
                self.assertFalse((Path(folder) / 'data').exists(), 'the file comes with the last row only')
                exporter.Exporter.playback_report(stand, dict(ROW, game=game, last=True, games=[[1, game]]))
            self.assertEqual(logs.records[0].getMessage(),
                             'Playback cost run r1 on 34_redshire: no shadows: game 31.2 frames/s (p50/p95/longest 32.0/40.0/80.5 ms; most often 33 ms x40, 25 ms x9), page 60.0 frames/s '
                             '(p50/p95/longest 16.7/17.1/33.4 ms), pictures 60.0/s, GPU shadows 0.0 + view 3.2 ms (mean a picture), finished after 12.0/40.0 ms '
                             '(p50/p95), JS 4.0/6.0 ms (p50/p95), of it the step with the shadows 2.0/3.0; 2560x1440, 1200000 triangles, 900 draw calls, '
                             '12 vehicles in sight, full screen')
            self.assertEqual(exporter.read_data_file(str(Path(folder) / 'data' / 'cost-run.js')), {'run': 'r1', 'games': [[1, game]]})

    def test_the_view_it_ran_in(self):
        for fields, words in ((dict(full=False, by='new'), 'window new view'), (dict(full=False, by='old'), 'window'), (dict(full=True), 'full screen'), (dict(full=True, by='old'), 'full screen'),
                              (dict(full=True, by='new'), 'full screen new view')):
            self.assertTrue(cost_run.line(dict(ROW, **fields)).endswith('vehicles in sight, ' + words), fields)
            self.assertIn(', %s; camera' % words, cost_run.live_line(dict(ROW, **fields)))

    def test_nothing_known(self):
        text = cost_run.line({'run': 'r1', 'name': '<b>x', 'gpuView': None, 'game': None})
        self.assertIn('on ?: bx: game frames not counted, page - frames/s', text)
        self.assertNotRegex(text, 'nan|None')


if __name__ == '__main__':
    unittest.main()
