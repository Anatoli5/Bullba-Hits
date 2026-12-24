"""mod/local_armor_inspector/picture_size.py and its use in presentation.py (23.12.2026, BACKLOG 244): the replay player's
picture drawn with fewer pixels and stretched by the game. The stand-ins keep the client's contract as read from its bytecode
(WebBrowser.pyc, lobby/Browser.pyc, the Flash class net.wg.gui.lobby.browser.Browser); whether the game does so is for the game
to show.

    python -m pytest tests/test_picture_size.py
"""
import json
import os
import sys
import tempfile
import types
import unittest
import urllib
import urllib.request
from unittest.mock import patch

# presentation.py is Python 2.7 source for the game (as tests/test_page_channel.py)
if not hasattr(urllib, 'pathname2url'): urllib.pathname2url = urllib.request.pathname2url

from mod.local_armor_inspector import picture_size, presentation


class Event(list):
    def __iadd__(self, handler):
        self.append(handler)
        return self

    def __isub__(self, handler):
        if handler in self: self.remove(handler)
        return self

    def __call__(self, *args):
        for handler in self[:]: handler(*args)


class Web(object):
    """WebBrowser: what reaches the engine (resize, injectMouseMoveEvent, injectMouseWheelEvent)."""
    def __init__(self):
        self.onResized, self.onLoadEnd = Event(), Event()
        self.focused, self.down, self.engine = True, False, []

    def updateSize(self, size): self.engine.append(('resize', size[0], size[1], size[2]))

    def browserMove(self, x, y, z):
        if not self.focused: return
        self.engine.append(('wheel', z * 20) if z != 0 else ('move', x, y))

    def browserDown(self, x, y, z):
        if self.down: return
        if not self.focused:
            self.focused = self.down = True
            self.browserUp(x, y, z)
            self.browserMove(x, y, z)
        self.down = True

    def browserUp(self, x, y, z): self.down = False

    def navigate(self, url): pass

    def answer(self):
        """The engine reports the last size it was given."""
        last = [e for e in self.engine if e[0] == 'resize'][-1]
        self.onResized(last[1], last[2])


class View(object):
    """The Browser view with its Flash side: a component of width x height, its one bitmap and when that is loaded again."""
    def __init__(self, web, width, height, scale=1):
        self.web, self.width, self.height, self.scale = web, width, height, scale
        self._Browser__size, self.dirty, self.loads, self.drawn = None, False, 0, None
        web.onResized += self.as_resizeS

    def draw(self):         # Flash Browser.draw on an invalid size -> setBrowserSizeS
        if self.drawn: self.dirty = True
        self._Browser__size = (self.width * self.scale, self.height * self.scale, self.scale)
        self.web.updateSize(self._Browser__size)

    def as_resizeS(self, width, height):
        if self.drawn is None or self.dirty or (width, height) != (self.width, self.height):
            self.loads += 1
            self.drawn = True       # onBgLoaderCompleteHandler: the bitmap takes the component's size
        self.dirty = False


class Base(unittest.TestCase):
    def setUp(self):
        self.ticks = []
        for context in (patch.dict(picture_size._state, broken=False),
                        patch.dict(sys.modules, BigWorld=types.SimpleNamespace(callback=lambda delay, fn: self.ticks.append(fn)))):
            context.start()
            self.addCleanup(context.stop)

    def tick(self):
        due, self.ticks[:] = self.ticks[:], []
        for fn in due: fn()

    def fit(self, share, picture=None):
        return picture_size.fitted(picture, self.web, lambda: self.view, self.ticks.append, share)

    def shown(self, width=2560, height=1440, scale=1):
        self.web = Web()
        self.view = View(self.web, width, height, scale)
        self.view.draw()
        self.web.answer()


class Maths(unittest.TestCase):
    def test_sizes(self):
        self.assertEqual(picture_size.scaled_size((2560, 1440, 1), .75), (1920, 1080, .75))
        self.assertEqual(picture_size.scaled_size((2560, 1440, 1), .9), (2304, 1296, .9))
        self.assertEqual(picture_size.scaled_size((3840.0, 2160.0, 1.5), .75), (2880.0, 1620.0, 1.125))
        for w, h, scale in ((2355, 1101, 1), (2355, 877, 1), (1484, 576, 1), (960, 540, 1), (3840, 2160, 2)):
            for share in picture_size.SHARES:
                small = picture_size.scaled_size((w, h, scale), share / 100.0)
                self.assertLessEqual(abs(small[0] / small[2] - w / scale), 1, 'the page keeps its layout')
                self.assertLessEqual(abs(small[1] / small[2] - h / scale), 1)

    def test_the_numbers_keep_their_type(self):
        self.assertIs(type(picture_size.scaled(101, .75)), int)
        self.assertIs(type(picture_size.scaled(101.0, .75)), float)


class OneBrowser(Base):
    def test_at_100_nothing_of_the_client_is_touched(self):
        self.shown()
        before = dict(vars(self.web))
        self.assertIsNone(self.fit(100))
        self.assertEqual(vars(self.web), before)

    def test_a_change_while_open_and_back(self):
        self.shown()
        picture, loads = self.fit(75), self.view.loads
        self.assertEqual(len(self.web.engine), 1, 'nothing from inside the page\'s own command')
        self.tick()
        self.assertEqual(self.web.engine[-1], ('resize', 1920, 1080, .75))
        self.web.answer()
        self.assertEqual(self.view.loads, loads + 1, 'Flash loads the smaller bitmap')
        self.web.browserMove(1000, 500, 0)
        self.web.browserMove(0, 0, 3)
        self.assertEqual(self.web.engine[-2:], [('move', 750, 375), ('wheel', 60)])
        picture = self.fit(100, picture)
        self.tick()
        self.assertEqual(self.web.engine[-1], ('resize', 2560, 1440, 1))
        self.web.onResized(1920, 1080)      # a late report of the size before is not the answer
        loads = self.view.loads
        self.web.answer()
        self.assertEqual(self.view.loads, loads + 1, 'the whole bitmap too, though its size is the component\'s')
        self.web.answer()
        self.assertEqual(self.view.loads, loads + 1, 'once')
        size = (2560, 1440, 1)
        self.web.browserMove(1001, 501, 0)
        self.assertEqual(self.web.engine[-1], ('move', 1001, 501))
        self.assertIs(picture.resize((size,))[0], size)

    def test_a_click_into_an_unfocused_page_is_scaled_once(self):
        self.shown()
        self.fit(75)
        self.tick()
        self.web.focused = False
        self.web.browserDown(1000, 500, 0)
        self.assertEqual(self.web.engine[-1], ('move', 750, 375))

    def test_the_mouse_follows_the_size_that_was_sent(self):
        self.shown()
        self.fit(75)
        self.web.browserMove(1000, 500, 0)
        self.assertEqual(self.web.engine[-1], ('move', 1000, 500), 'the smaller size is not out yet')

    def test_from_the_first_size_on(self):
        self.web = Web()
        self.view = None
        self.fit(90)
        self.view = View(self.web, 2560, 1440)
        self.view.draw()
        self.tick()
        self.assertEqual(self.web.engine, [('resize', 2304, 1296, .9)])

    def test_a_window_step_keeps_the_share(self):
        self.shown(2355, 1101)
        self.fit(75)
        self.tick()
        self.view.width, self.view.height = 2355, 877
        self.view.draw()
        self.assertEqual(self.web.engine[-1], ('resize', 1766, 658, .75))

    def test_interface_scale(self):
        self.shown(1280, 720, 2)
        self.fit(75)
        self.tick()
        self.assertEqual(self.web.engine[-1], ('resize', 1920, 1080, 1.5))

    def test_a_failure_leaves_the_whole_picture_and_one_warning(self):
        self.shown()
        picture = self.fit(75)
        self.tick()
        with self.assertLogs('local.armor_inspector', level='WARNING') as logs:
            self.web.browserMove('?', None, 0)
            self.tick()
            self.web.browserMove(1000, 500, 0)
            self.fit(90, picture)
            other = self.web
            self.shown()
            self.assertIsNone(self.fit(75))
        self.assertEqual(len(logs.output), 1)
        self.assertEqual(other.engine[-3:], [('move', '?', None), ('resize', 2560, 1440, 1), ('move', 1000, 500)])
        self.assertFalse({'updateSize', 'browserMove'} & set(vars(other)))

    def test_a_browser_of_another_make(self):
        self.web, self.view = types.SimpleNamespace(updateSize=lambda size: None), None
        with self.assertLogs('local.armor_inspector', level='WARNING') as logs: self.fit(75)
        self.assertEqual(len(logs.output), 1)
        self.assertEqual(list(vars(self.web)), ['updateSize'])

    def test_closed_it_takes_everything_off_and_a_wrapper_under_it_stays(self):
        self.shown()
        under, seen = self.web.updateSize, []
        def noted(size):
            seen.append(size)
            return under(size)
        self.web.updateSize = noted         # WindowTrace.patch, made before
        handlers = len(self.web.onResized)
        picture = self.fit(75)
        self.tick()
        self.assertEqual(seen, [(1920, 1080, .75)], 'the window\'s log line says what went to the engine')
        picture.close()
        self.assertIs(vars(self.web)['updateSize'], noted)
        self.assertNotIn('browserMove', vars(self.web))
        self.assertEqual(len(self.web.onResized), handlers)


class InTheMod(Base):
    """presentation.py: which browser gets it, and what is remembered."""
    def setUp(self):
        Base.setUp(self)
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.file = os.path.join(temp.name, 'replays-view.json')
        package = types.ModuleType('local_armor_inspector')
        exporter = types.ModuleType('local_armor_inspector.exporter')
        def write(path, data):
            with open(path, 'wb') as stream: stream.write(data)
        exporter.atomic_write = write
        for context in (patch.object(presentation, 'VIEW_MODE_FILE', self.file), patch.object(presentation, '_view', None),
                        patch.dict(sys.modules, {'local_armor_inspector': package, 'local_armor_inspector.exporter': exporter}),
                        patch.dict(presentation._full, view=None, web=None, picture=None, window=presentation.REPLAYS), patch.dict(presentation._paths),
                        patch.dict(presentation._fragments), patch.dict(presentation._viewer, trace=None), patch.object(presentation, '_trace', None)):
            context.start()
            self.addCleanup(context.stop)

    def say(self, percent): presentation._handle_web_command(types.SimpleNamespace(action='pictureSize', percent=percent), None)

    def full(self):
        self.shown()
        view = types.SimpleNamespace(getBrowser=lambda: self.web, _WebView__browserView=self.view)
        presentation._full['view'] = view
        return view

    def test_the_full_screen_view_at_once_and_remembered_beside_the_mode(self):
        presentation.remember_view_mode('full')
        self.full()
        self.say(75)
        self.tick()
        self.assertEqual(self.web.engine[-1], ('resize', 1920, 1080, .75))
        with open(self.file) as stream: self.assertEqual(json.load(stream), {'mode': 'full', 'picture': 75, 'screen': 'old', 'windowBy': 'old', 'hangar': 'drawn'})
        presentation._view = None           # the next session
        self.assertEqual((presentation.view_mode(), presentation.view_picture()), ('full', 75))
        presentation.remember_view_mode('window')
        self.assertEqual(presentation.view_picture(), 75)

    def test_a_file_of_before_reads_100(self):
        with open(self.file, 'w') as stream: stream.write('{"mode": "full"}')
        self.assertEqual((presentation.view_mode(), presentation.view_picture()), ('full', 100))

    def test_odd_words_change_nothing(self):
        for percent in (None, True, 0, 50, '75', 200): self.say(percent)
        self.assertEqual(presentation.view_picture(), 100)

    def test_a_page_switch_in_full_screen(self):
        self.full()
        self.say(75)
        self.tick()
        with patch.object(presentation, 'close_other', lambda window: None):
            presentation.navigate_full(presentation.HITS, '/game/Viewer.html', '')
            self.tick()
            self.assertEqual(self.web.engine[-1], ('resize', 2560, 1440, 1), 'the Hits page is whole')
            presentation.navigate_full(presentation.REPLAYS, '/game/playback.html', '')
            self.tick()
        self.assertEqual(self.web.engine[-1], ('resize', 1920, 1080, .75))

    def test_the_view_gone_leaves_nothing(self):
        view = self.full()
        self.say(75)
        presentation.fullscreen_gone(view)
        self.assertFalse({'updateSize', 'browserMove'} & set(vars(self.web)))
        self.assertIsNone(presentation._full['picture'])

    def test_the_windows(self):
        presentation.remember_view(picture=75)
        controller = types.SimpleNamespace(getBrowser=lambda browser_id: self.web, onBrowserDeleted=Event())
        for window, smaller in ((presentation.HITS, False), (presentation.REPLAYS, True)):
            self.shown()
            presentation.follow_window(controller, 1, 0, window=window)
            trace = presentation.window_trace(window)
            trace.view = self.view
            self.view.draw()
            self.assertEqual(self.web.engine[-1][1:3], (1920, 1080) if smaller else (2560, 1440), window)
            trace.close()
            self.assertFalse({'updateSize', 'browserMove'} & set(vars(self.web)))


if __name__ == '__main__': unittest.main()
