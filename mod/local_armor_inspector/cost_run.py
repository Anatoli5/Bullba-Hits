# -*- coding: utf-8 -*-
"""The replay player's cost run, the game's side (23.12.2026, BACKLOG 244): the game's OWN frames while the page measures
what each part of it costs (web/playback/cost-run.js; the page commands 'playbackReport' of kind 'cost').

The page says when a phase begins and ends; FrameRun takes both on the game thread as the command arrives and stamps every
frame of the game between them (a BigWorld.callback(0) chain that lives only while a run is on). The page's figures of the
phase come a little later ('row') and go on with the game's to the export thread: one log line a phase (line) and, with the
last one, data/cost-run.js for the page's table - the mod cannot call into a page (presentation.notify_page)."""
from __future__ import absolute_import
import logging
import re
import time

LOG = logging.getLogger('local.armor_inspector')
CLOCK = getattr(time, 'perf_counter', None) or time.clock     # time.clock: the client's Python 2.7 on Windows
SILENCE = 10.0          # s without a word from the page: it is gone, the chain ends
PHASES_MAX = 32
DATA_KEY, DATA_NAME = 'costRun', 'cost-run.js'


def quant(values, q):
    """The page's own quantile (playback.js quant), None of nothing."""
    values = sorted(values)
    return values[min(len(values) - 1, int(q * len(values)))] if values else None


def common(gaps, most=5):
    """The most frequent intervals, [[whole ms, how many]...]: a game that waits for the screen shows only multiples of the
    screen's own interval (7, 14, 21... ms at 144 Hz), one that is simply busy a spread."""
    count = {}
    for gap in gaps: count[int(round(gap))] = count.get(int(round(gap)), 0) + 1
    return [[ms, count[ms]] for ms in sorted(count, key=lambda ms: (-count[ms], ms))[:most]]


def frames(stamps):
    """The game's frames of a phase from their times (s): frames/s, the interval's median, 95th and longest in ms, and the
    most frequent intervals; None with fewer than two frames."""
    gaps = [(b - a) * 1000.0 for a, b in zip(stamps, stamps[1:])]
    total = sum(gaps)
    if total <= 0: return None
    return {'fps': round(1000.0 * len(gaps) / total, 2), 'p50': round(quant(gaps, .5), 2), 'p95': round(quant(gaps, .95), 2),
            'longest': round(max(gaps), 2), 'common': common(gaps)}


class FrameRun(object):
    """One run at a time, all of it on the game thread. `callback(fn)`: fn on the game's next frame; `put(report)`: a row for
    the export thread; `in_battle()`."""
    def __init__(self, callback, put, in_battle=lambda: False, clock=CLOCK):
        self.callback, self.put, self.in_battle, self.clock = callback, put, in_battle, clock
        self.run = None         # the page's word for its run, None: none is on
        self.looping = False    # a callback is out: never two chains

    def word(self, report):
        """One 'cost' report of the page."""
        now, step, phase = self.clock(), report.get('step'), report.get('phase')
        run = re.sub(r'[^0-9A-Za-z]', '', str(report.get('run') or ''))[:20]
        if step == 'stop':
            if self.run is not None and run == self.run: self.stop('the page: %s' % text(report.get('why')))
            return
        if not run or isinstance(phase, bool) or not isinstance(phase, int) or not 0 <= phase < PHASES_MAX: return
        if step == 'begin':
            if self.in_battle(): return
            if run != self.run: self.run, self.games = run, {}
            self.open, self.stamps = phase, []
        if run != self.run: return      # a row or an end of a run that was ended here
        self.heard = now
        if step == 'begin':
            if not self.looping:
                self.looping = True
                self.callback(self.tick)
        elif step == 'end' and self.open == phase:
            self.games[phase] = frames(self.stamps)
            self.open, self.stamps = None, []
        elif step == 'row':
            report = dict(report, run=run, game=self.games.get(phase))
            if report.get('last') is True:
                report['games'] = [[i, self.games[i]] for i in sorted(self.games)]
                self.run = None
            self.put(report)

    def tick(self):
        """A frame of the game."""
        now = self.clock()
        if self.run is not None and now - self.heard > SILENCE: self.stop('no word from the page')
        elif self.run is not None and self.in_battle(): self.stop('a battle')
        if self.run is None:
            self.looping = False
            return
        if self.open is not None: self.stamps.append(now)
        try: self.callback(self.tick)
        except Exception:
            self.looping = False
            self.run = None
            raise

    def stop(self, why):
        """The run is over before its last row (the page's stop, its window closed, a battle, silence)."""
        if self.run is None: return
        LOG.info('Playback cost run %s ended early: %s', self.run, why)
        self.run = None


def text(value, most=60): return re.sub(r'[^0-9A-Za-z_.,:%()/ -]', '', str(value or ''))[:most]


def number(report, key):
    value = report.get(key)
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def words(values, form='%.1f'):
    """'a/b/c', '-' for one that is not known."""
    return '/'.join('-' if v is None else form % v for v in values)


def line(report):
    """The log line of one phase: the game's figures and the page's together."""
    game = report.get('game')
    def ms(*keys): return words([number(report, k) for k in keys])
    def whole(key): return int(number(report, key) or 0)
    return ('Playback cost run %s on %s: %s: %s, page %s frames/s (p50/p95/longest %s ms), pictures %s/s, GPU shadows %s + view %s ms '
            '(mean a picture), finished after %s ms (p50/p95), JS %s ms (p50/p95), of it the step with the shadows %s; %dx%d, '
            '%d triangles, %d draw calls, %d vehicles in sight, %s' % (
                text(report.get('run')), text(report.get('map')) or '?', text(report.get('name')) or '?',
                'game %.1f frames/s (p50/p95/longest %s ms; most often %s)' % (
                    game['fps'], words([game['p50'], game['p95'], game['longest']]),
                    ', '.join('%d ms x%d' % (ms, n) for ms, n in game.get('common') or []) or '-')
                if game else 'game frames not counted',
                ms('pageFps'), ms('pageP50', 'pageP95', 'pageMax'), ms('pics'), ms('gpuShadows'), ms('gpuView'), ms('doneP50', 'doneP95'),
                ms('jsP50', 'jsP95'), ms('stepP50', 'stepP95'), whole('w'), whole('h'), whole('tris'), whole('calls'), whole('vehicles'),
                'full screen' if report.get('full') is True else 'window'))
