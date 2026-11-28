# -*- coding: utf-8 -*-
"""Hits' map objects on a shot's path (BACKLOG 132 stage 6, 28.11.2026; outputs/shot-objects-2026-11-28.md E).

The user's case: Monastery 28.11 00:45 (bh_20261128_0045_usa-A83_T110E4_19_monastery.wotreplay), Ashigaru -> Vz. 71 Tesak
at replay clock 70.715, tracer 33570923: the shell flew through two fragiles before the Tesak. The events are the product
decoder's own of that replay window (tests/golden/shot-objects-hits-events-2026-11-28.json, cut from the replay with
replay_stream.Decoder; no nicknames). The mod's path from the replay to the Hits record runs here as in the game -
replay_records.Converter, replay_battle.build -, the battle goes through JSON as into its file, and the page half
(tests/test_shot_objects_hits.cjs, in the node suite: it runs this file with --write) checks that the Hits record of that
hit carries 2 passed objects and its hit line loses 50 mm, and that an older battle without the new records opens as
before (no objects, no chip). Here: what the mod's records carry.
"""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'mod'))
from local_armor_inspector import replay_records as rr  # noqa: E402
from local_armor_inspector import replay_battle as rb  # noqa: E402

EVENTS = os.path.join(HERE, 'golden', 'shot-objects-hits-events-2026-11-28.json')


def battle():
    with open(EVENTS) as f: events = json.load(f)['events']
    records, _ = rr.convert(events)
    return records, rb.build(records, None, 'monastery-20261128-0045')[0]


class HitsObjects(unittest.TestCase):
    def test_records_carry_the_raw_items(self):
        records, b = battle()
        self.assertEqual(records[0]['replayRecordsFormat'], 2)
        flagged = [d for d in b['destruction'] if any(t[2] == 1 for t in d['items'])]
        self.assertEqual(sorted(t for d in flagged for t in d['items']), [[1, 82, 1], [1, 83, 1]])
        self.assertTrue(all(d['area'] == b['destruction'][0]['area'] and len(d['area']) == 2 for d in b['destruction']),
                        'every update names its chunk entity\'s place')
        self.assertEqual(b['replay']['destruction'], len(b['destruction']))


def write(folder):
    """The battle as JSON (battle.json) and the same without its 'destruction' (old.json, records of format 1) - for the
    page half, tests/test_shot_objects_hits.cjs, which runs this."""
    _, b = battle()
    with open(os.path.join(folder, 'battle.json'), 'w') as f: json.dump(b, f)
    b.pop('destruction')
    with open(os.path.join(folder, 'old.json'), 'w') as f: json.dump(b, f)


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--write':
        write(sys.argv[2])
    else:
        unittest.main()
