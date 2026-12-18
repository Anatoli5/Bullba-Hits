"""The replay viewer's input line in game.log (exporter.playback_report, payload kind 'input'): since 27.11 (Mouse smoothing)
it also says how many of the intervals between the drag's pointer samples were 25 ms and longer and 33 ms and longer, of
how many, the longest, and the smoothing choice in force; a page of an earlier build (no such figures) gives the line as
before.

    python -m pytest tests/test_playback_input_line.py
"""
import logging
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'mod'))
from local_armor_inspector import exporter as ex  # noqa: E402

BASE = {'kind': 'input', 'battleId': 'b1', 'inputP50': 21.5, 'inputP95': 40.2, 'inputs': 120, 'frameP50': 16.7,
        'frameP95': 18.1, 'full': False}


class InputLine(unittest.TestCase):
    def line(self, payload):
        with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
            self.assertEqual(ex.Exporter.playback_report(object(), payload), 'none')
        self.assertEqual(len(logs.records), 1)
        return logs.records[0].getMessage()

    def test_feed_figures(self):
        payload = dict(BASE, gaps=212, gaps25=14, gaps33=3, gapLongest=61.04, smoothing='33')
        text = self.line(payload)
        self.assertIn('Playback page input delay on b1: p50 21.5 ms, p95 40.2 ms over 120 inputs', text)
        self.assertTrue(text.endswith('; window; pointer gaps 25+/33+ ms: 14/3 of 212, longest 61.0 ms; smoothing 33'), text)

    def test_earlier_page(self):
        text = self.line(dict(BASE))
        self.assertTrue(text.endswith('frame interval p50 16.7 ms, p95 18.1 ms; window'), text)

    def test_odd_values(self):
        text = self.line(dict(BASE, gaps=5, gaps25='x', gaps33=None, gapLongest=True, smoothing='<b>'))
        self.assertIn('pointer gaps 25+/33+ ms: 0/0 of 5, longest nan ms; smoothing b', text)



class OpeningLine(unittest.TestCase):
    """18.12: the page's own finished line of an opening rides on the opening's log line as '; page: <text>' - a string
    only, newlines and control characters as spaces, at most 3000 characters; the fixed fields unchanged."""
    def line(self, payload):
        stand = type('Stand', (), {'folder': str(ROOT / 'no-such-cfg'), 'session_started': 0.0})()
        with self.assertLogs('local.armor_inspector', level=logging.INFO) as logs:
            ex.Exporter.playback_report(stand, payload)
        return logs.records[-1].getMessage()

    def test_page_line(self):
        base = {'battleId': 'b1', 'map': '05_prohorovka', 'mapFrom': 'built', 'battleFrom': 'replay', 'webgl': True}
        plain = self.line(dict(base))
        self.assertTrue(plain.startswith('Playback page opened battle b1 on 05_prohorovka: map from built'), plain)
        self.assertTrue(plain.endswith('; WebGL created; map raw files none'), plain)
        text = self.line(dict(base, line='opening 61.2 s:\nfile 0.8 s\tbattle 4.1 s' + 'x' * 5000))
        self.assertTrue(text.startswith(plain + '; page: opening 61.2 s: file 0.8 s battle 4.1 s'), text)
        self.assertEqual(len(text) - len(plain), len('; page: ') + 3000)
        self.assertEqual(self.line(dict(base, line={'a': 1})), plain)


if __name__ == '__main__':
    unittest.main()
