# -*- coding: utf-8 -*-
"""The replay player's cost run, the game's side (23.12.2026, BACKLOG 244): the game's OWN frames while the page measures
what each part of it costs (web/playback/cost-run.js; the page commands 'playbackReport' of kind 'cost').

The page says when a phase begins and ends; FrameRun takes both on the game thread as the command arrives and stamps every
frame of the game between them (a BigWorld.callback(0) chain that lives only while a run is on). The page's figures of the
phase come a little later ('row') and go on with the game's to the export thread: one log line a phase (line) and, with the
last one, data/cost-run.js for the page's table - the mod cannot call into a page (presentation.notify_page).

The same counter runs while the page's cost readout is on (23.12, step 'live'): the page's word every few seconds ends one
span and begins the next; each span is one log line (live_line) and data/cost-live.js, from which the readout takes the
game's frames a second. Never beside a measured run: its first phase takes the counter over, a live word meanwhile is not heard.
The page's automatic picture rate (Settings > Load > pictures a second: auto) hears the same spans with the readout off: its
words are 'quiet' - the file is written, no line - and each change of the rate is one line of its own ('rate', rate_line).
A span also says whether the game was in front ('front': None where the client does not tell)."""
from __future__ import absolute_import
import logging
import re
import time

LOG = logging.getLogger('local.armor_inspector')
CLOCK = getattr(time, 'perf_counter', None) or time.clock     # time.clock: the client's Python 2.7 on Windows
SILENCE = 10.0          # s without a word from the page: it is gone, the chain ends
PHASES_MAX = 32
DATA_KEY, DATA_NAME = 'costRun', 'cost-run.js'
LIVE_KEY, LIVE_NAME = 'costLive', 'cost-live.js'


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
    the export thread; `in_battle()`; `front()`: whether the game is the window in front, None: not known."""
    def __init__(self, callback, put, in_battle=lambda: False, clock=CLOCK, front=lambda: None):
        self.callback, self.put, self.in_battle, self.clock, self.front = callback, put, in_battle, clock, front
        self.quiet = False      # the live run is the automatic rate's alone: no lines
        self.behind = False     # the game was not in front for a part of the open span
        self.run = None         # the page's word for its run, None: none is on
        self.live = False       # that run is the cost readout's own, not a measured one
        self.looping = False    # a callback is out: never two chains

    def word(self, report):
        """One 'cost' report of the page."""
        now, step, phase = self.clock(), report.get('step'), report.get('phase')
        run = re.sub(r'[^0-9A-Za-z]', '', str(report.get('run') or ''))[:20]
        if step == 'stop':
            if self.run is not None and run == self.run: self.stop('the page: %s' % text(report.get('why')))
            return
        if step == 'live':
            if run: self.beat(run, report, now)
            return
        if step == 'rate':
            self.put(report)
            return
        if not run or isinstance(phase, bool) or not isinstance(phase, int) or not 0 <= phase < PHASES_MAX: return
        if step == 'begin':
            if self.in_battle(): return
            if run != self.run: self.run, self.games, self.live, self.quiet = run, {}, False, False
            self.open, self.stamps = phase, []
        if run != self.run: return      # a row or an end of a run that was ended here
        self.heard = now
        if step == 'begin': self.begin()
        elif step == 'end' and self.open == phase:
            self.games[phase] = frames(self.stamps)
            self.open, self.stamps = None, []
        elif step == 'row':
            report = dict(report, run=run, game=self.games.get(phase))
            if report.get('last') is True:
                report['games'] = [[i, self.games[i]] for i in sorted(self.games)]
                self.run = None
            self.put(report)

    def begin(self):
        if self.looping: return
        self.looping = True
        self.callback(self.tick)

    def beat(self, run, report, now):
        """The cost readout's word: the frames since its last one go on with the page's figures; its first word only begins."""
        if self.in_battle() or self.run is not None and not self.live: return
        self.heard, self.quiet = now, report.get('quiet') is True
        front = self.front()
        if run != self.run:
            self.run, self.live, self.open, self.stamps, self.behind = run, True, 'live', [], front is False
            self.begin()
            return
        game, self.stamps = frames(self.stamps), self.stamps[-1:]
        self.put(dict(report, run=run, game=game, front=False if self.behind else front))
        self.behind = front is False

    def tick(self):
        """A frame of the game."""
        now = self.clock()
        if self.run is not None and now - self.heard > SILENCE: self.stop('no word from the page')
        elif self.run is not None and self.in_battle(): self.stop('a battle')
        if self.run is None:
            self.looping = False
            return
        if self.open is not None: self.stamps.append(now)
        if self.live and not self.behind: self.behind = self.front() is False
        try: self.callback(self.tick)
        except Exception:
            self.looping = False
            self.run = None
            raise

    def stop(self, why):
        """The run is over before its last row (the page's stop, its window closed, a battle, silence)."""
        if self.run is None: return
        if self.live:
            if not self.quiet: LOG.info('Playback cost live ended: %s', why)
        else: LOG.info('Playback cost run %s ended early: %s', self.run, why)
        self.run = None


def text(value, most=60): return re.sub(r'[^0-9A-Za-z_.,:%()/ -]', '', str(value or ''))[:most]


def number(report, key):
    value = report.get(key)
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def words(values, form='%.1f'):
    """'a/b/c', '-' for one that is not known."""
    return '/'.join('-' if v is None else form % v for v in values)


def game_words(game):
    """The game's own frames of a phase or a span."""
    if not game: return 'game frames not counted'
    return 'game %.1f frames/s (p50/p95/longest %s ms; most often %s)' % (
        game['fps'], words([game['p50'], game['p95'], game['longest']]),
        ', '.join('%d ms x%d' % (ms, n) for ms, n in game.get('common') or []) or '-')


def view_words(report):
    """The view the page ran in ('by': which of the game's two views the full screen stood in, presentation.FULL_SCREENS)."""
    if report.get('full') is not True: return 'window'
    return 'full screen new view' if report.get('by') == 'new' else 'full screen'


def readers(report):
    """(ms, whole): the report's figures as words - 'a/b', '-' for one not known - and as whole numbers."""
    return lambda *keys: words([number(report, k) for k in keys]), lambda key: int(number(report, key) or 0)


def line(report):
    """The log line of one phase: the game's figures and the page's together."""
    ms, whole = readers(report)
    return ('Playback cost run %s on %s: %s: %s, page %s frames/s (p50/p95/longest %s ms), pictures %s/s, GPU shadows %s + view %s ms '
            '(mean a picture), finished after %s ms (p50/p95), JS %s ms (p50/p95), of it the step with the shadows %s; %dx%d, '
            '%d triangles, %d draw calls, %d vehicles in sight, %s' % (
                text(report.get('run')), text(report.get('map')) or '?', text(report.get('name')) or '?', game_words(report.get('game')),
                ms('pageFps'), ms('pageP50', 'pageP95', 'pageMax'), ms('pics'), ms('gpuShadows'), ms('gpuView'), ms('doneP50', 'doneP95'),
                ms('jsP50', 'jsP95'), ms('stepP50', 'stepP95'), whole('w'), whole('h'), whole('tris'), whole('calls'), whole('vehicles'),
                view_words(report)))


def live_line(report):
    """The log line of one span of the cost readout. The size: the pixels drawn, of the page's own size; the camera in the
    game's axes (x east, y up, z north), its look turned from north to the east and up (degrees)."""
    ms, whole = readers(report)
    moved = whole('moves')
    return ('Playback cost live on %s: %s, page %s frames/s, pictures %s/s; %dx%d of %dx%d, picture size %d %%, %d pictures/s %s, '
            '%s%s; camera %s, distance %s m, yaw/pitch %s; %d triangles, %d draw calls, %d vehicles in sight; pointer %s' % (
                text(report.get('map')) or '?', game_words(report.get('game')), ms('pageFps'), ms('pics'), whole('w'), whole('h'),
                whole('pageW'), whole('pageH'), whole('picture'), whole('rate'), 'by auto' if report.get('auto') is True else 'chosen',
                view_words(report), ', the game not in front' if report.get('front') is False else '', ms('x', 'y', 'z'), ms('dist'),
                ms('yaw', 'pitch'), whole('tris'), whole('calls'), whole('vehicles'),
                '%d intervals in drags (p50/p95/longest %s ms)' % (moved, ms('moveP50', 'moveP95', 'moveMax')) if moved else 'not dragged'))


def rate_line(report):
    """The log line of one change of the automatic picture rate."""
    ms, whole = readers(report)
    return 'Playback picture rate (auto): %d -> %d a second: %s; game %s frames/s; %dx%d, %s' % (
        whole('from'), whole('to'), text(report.get('why')) or '?', ms('fps'), whole('w'), whole('h'), view_words(report))
