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

    def test_nothing_known(self):
        text = cost_run.line({'run': 'r1', 'name': '<b>x', 'gpuView': None, 'game': None})
        self.assertIn('on ?: bx: game frames not counted, page - frames/s', text)
        self.assertNotRegex(text, 'nan|None')


if __name__ == '__main__':
    unittest.main()
