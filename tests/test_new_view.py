"""The replay player's full screen in the client's Gameface browser view, a trial (23.12.2026, BACKLOG 244): presentation.py
new_view_opens and what follows it. The stand-ins keep the client's contract as read from the bytecode of 2.4.2.2
(gui/impl/lobby/common/browser_view, gui/impl/common/browser, gui/impl/pub/lobby_window, frameworks/wulf, PlayerEvents);
whether the game shows the page this way, and how fast, is for the game to tell.

    python -m pytest tests/test_new_view.py
"""
import json
import os
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from tests import test_page_channel as channel
from mod.local_armor_inspector import presentation

LOG = 'local.armor_inspector'
STATE = 'battle=b1&at=5.00'


class Event(list):
    """The client's Event: a listener once, a missing one removed in silence, an error raised on."""
    def __iadd__(self, fn):
        if fn not in self: self.append(fn)
        return self

    def __isub__(self, fn):
        if fn in self: self.remove(fn)
        return self

    def __call__(self, *args):
        for fn in self[:]: fn(*args)


class State(object):
    def __init__(self, value): self.value = value


class Model(object):
    def __init__(self): self.states = dict.fromkeys(('Browser', 'Page', 'Tex'), 'initialization')
    def getBrowserState(self): return State(self.states['Browser'])
    def getPageState(self): return State(self.states['Page'])
    def getTexState(self): return State(self.states['Tex'])


class NewView(unittest.TestCase):
    def setUp(self):
        channel.FullScreenTests.setUp(self)
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.file = os.path.join(temp.name, 'replays-view.json')
        for context in (patch.object(presentation, 'VIEW_MODE_FILE', self.file), patch.object(presentation, '_view', None),
                        patch.dict(presentation._full), patch.dict(presentation._fragments), patch.dict(sys.modules, channel.TOP_LEVEL)):
            context.start()
            self.addCleanup(context.stop)
        self.rec = rec = channel.FullScreenTests.client(self)
        self.opened, self.breaks = [], None
        self.now = 1000.0
        self.events = types.SimpleNamespace(onArenaCreated=Event(), onAccountBecomeNonPlayer=Event())
        browsers = self.browsers = {}
        test = self

        class BrowserView(object):
            __slots__ = ('onBrowserObtained', 'browser', '_Browser__browserId', 'settings', 'layout', 'model', 'window', 'dead')

            def __init__(self, layoutID, settings):
                if test.breaks == 'view': raise RuntimeError('no such layout')
                self.layout, self.settings, self.window, self.dead = layoutID, settings, None, False
                self.onBrowserObtained, self.model, self._Browser__browserId = Event(), Model(), 501
                self.browser = browsers[501] = types.SimpleNamespace(onLoadEnd=Event(), navigate=lambda url: rec.setdefault('urls', []).append(url))

            def getViewModel(self): return self.model
            def _onLoaded(self, *args, **kwargs): pass
            def _finalize(self): browsers.pop(501, None)
            def destroyWindow(self): self.window.destroy() if self.window else self._gone()

            def _gone(self):
                if not self.dead:
                    self.dead = True
                    self._finalize()

        class LobbyWindow(object):
            def __init__(self, wndFlags=None, decorator=None, content=None, parent=None, layer=None):
                if test.breaks == 'window': raise RuntimeError('no window')
                self.flags, self.content, self.layer, content.window = wndFlags, content, layer, self
                rec['window'] = self

            def load(self):
                if test.breaks == 'load': raise RuntimeError('not loaded')

            def destroy(self): self.content._gone()

        def module(name, **names):
            m = types.ModuleType(name)
            m.__dict__.update(names)
            return m
        mods = dict((n, module(n)) for n in ('gui.impl', 'gui.impl.lobby', 'gui.impl.lobby.common', 'gui.impl.pub'))
        layout = types.SimpleNamespace(views=types.SimpleNamespace(lobby=types.SimpleNamespace(common=types.SimpleNamespace(BrowserView=lambda: 77))))
        mods['gui.impl.gen'] = module('gen', R=layout)
        mods['gui.impl.lobby.common.browser_view'] = module('browser_view', BrowserView=BrowserView, makeSettings=lambda **k: k)
        mods['gui.impl.pub.lobby_window'] = module('lobby_window', LobbyWindow=LobbyWindow)
        mods['frameworks.wulf'] = module('wulf', WindowLayer=types.SimpleNamespace(FULLSCREEN_WINDOW='fullscreen'),
                                         ViewFlags=types.SimpleNamespace(VIEW='view'), WindowFlags=types.SimpleNamespace(WINDOW=1, WINDOW_FULLSCREEN=1024))
        mods['PlayerEvents'] = module('PlayerEvents', g_playerEvents=self.events)
        dependency = sys.modules['helpers.dependency']
        controller = types.SimpleNamespace(getBrowser=browsers.get, delBrowser=lambda i: (rec['deleted'].append(i), browsers.pop(i, None)))
        instance = dependency.instance
        control = sys.modules['skeletons.gui.game_control'].IBrowserController
        for context in (patch.dict(sys.modules, mods), patch.object(presentation.time, 'time', lambda: self.now),
                        patch.object(dependency, 'instance', lambda cls: controller if cls is control else instance(cls)),
                        patch.object(presentation, 'open_in_game', lambda path, fragment='host=game', window=presentation.HITS: self.opened.append((fragment, window)))):
            context.start()
            self.addCleanup(context.stop)
        self.trace = types.SimpleNamespace(window=types.SimpleNamespace(destroy=lambda: rec['destroyed'].append('window')))
        presentation._viewer['trace'] = self.trace
        self.say(action='fullScreenBy', by='new')

    def say(self, **fields): presentation._handle_web_command(channel.Command(**fields), {})

    def tick(self, seconds=0):
        """The callbacks of the next `seconds`."""
        self.now += seconds
        due, self.rec['callbacks'][:] = [c for c in self.rec['callbacks'] if c[0] <= seconds], [c for c in self.rec['callbacks'] if c[0] > seconds]
        for _, fn in due: fn()

    def open(self, stands=True, shown=True):
        self.say(action='fullscreen', on=True, state=STATE)
        view = self.rec['window'].content
        if stands: view._onLoaded()
        if shown: view.model.states = dict.fromkeys(view.model.states, 'loaded')
        return view

    def old_opened(self): return [e['ctx']['url'].split('#')[1] for e in self.rec['events']]

    def test_the_choice_is_remembered_and_the_old_view_is_the_default(self):
        with open(self.file) as stream: self.assertEqual(json.load(stream)['screen'], 'new')
        presentation._view = None
        self.assertEqual(presentation.view_screen(), 'new')
        with self.assertLogs(LOG, level='WARNING'): self.say(action='fullScreenBy', by='other')
        self.assertEqual(presentation.view_screen(), 'new')
        self.say(action='fullScreenBy', by='old')
        self.say(action='fullscreen', on=True, state=STATE)
        self.assertEqual(self.old_opened(), ['host=game&view=full&' + STATE])
        self.assertNotIn('window', self.rec)
        with open(self.file, 'w') as stream: stream.write('{"mode": "full", "screen": "third"}')
        presentation._view = None
        self.assertEqual((presentation.view_mode(), presentation.view_screen()), ('full', 'old'))

    def test_it_opens_in_a_full_screen_lobby_window_and_the_window_goes(self):
        view = self.open()
        window, settings = self.rec['window'], view.settings
        self.assertEqual((window.flags, window.layer, view.layout), (1025, 'fullscreen', 77))
        self.assertEqual(settings['url'].split('#')[1], 'host=game&view=full&by=new&' + STATE)
        self.assertEqual((settings['isClosable'], settings['allowRightClick'], settings['viewFlags'], settings['restoreBackground']), (False, True, 'view', True))
        self.assertEqual([h.name for h in settings['webHandlers']], [presentation.WEB_COMMAND])
        self.assertEqual((view.browser.allowMiddleClick, view.browser.ignoreCtrlClick, view.browser.ignoreShiftClick), (True, False, False))
        self.assertEqual((self.rec['destroyed'], presentation.fullscreen_page(), presentation.view_mode()), (['window'], presentation.REPLAYS, 'full'))
        with self.assertLogs(LOG, level='INFO') as logs: self.tick(1)
        self.assertIn('the page is shown', logs.output[0])
        self.assertEqual((self.old_opened(), self.rec['callbacks']), ([], []))
        # the picture size has no hold there, and a page switch keeps the word
        self.say(action='pictureSize', percent=75)
        self.assertNotIn('updateSize', vars(view.browser))
        presentation.navigate_full(presentation.REPLAYS, presentation._viewer['path'], 'battle=b2')
        self.assertTrue(self.rec['urls'][0].endswith('#host=game&view=full&by=new&battle=b2'))

    def test_esc_and_the_pages_button_bring_the_window_back_on_the_last_state(self):
        view = self.open()
        self.tick(1)
        self.say(action='viewState', state='battle=b1&at=9.00')
        view.onCloseView()                                  # the client's own Esc
        self.assertEqual(self.opened, [('host=game&battle=b1&at=9.00', presentation.REPLAYS)])
        self.assertFalse(view.dead, 'not from inside its own command')
        self.tick()
        self.assertTrue(view.dead)
        self.assertEqual((self.browsers, presentation.fullscreen_open(), presentation.view_mode()), ({}, False, 'window'))
        self.assertEqual((len(self.events.onArenaCreated), len(self.events.onAccountBecomeNonPlayer)), (0, 0))
        view = self.open()
        self.say(action='fullscreen', on=False, state='battle=b1&at=11.00')
        self.tick(1)
        self.assertEqual((self.opened[-1][0], view.dead, self.old_opened()), ('host=game&battle=b1&at=11.00', True, []))

    def test_every_failing_step_opens_the_old_full_screen_with_one_line(self):
        for step in ('view', 'window', 'load'):
            with self.subTest(step):
                self.breaks, self.rec['events'][:] = step, []
                self.say(action='fullScreenBy', by='old')
                self.say(action='fullScreenBy', by='new')
                with self.assertLogs(LOG, level='WARNING') as logs: self.say(action='fullscreen', on=True, state=STATE)
                self.assertEqual(len(logs.output), 1)
                self.assertIn('failed at step %s (RuntimeError' % step, logs.output[0])
                self.assertEqual((self.old_opened(), self.browsers, presentation.new_view_opening()), (['host=game&view=full&' + STATE], {}, None))
                self.assertEqual(len(self.events.onArenaCreated), 0)
                self.assertEqual(self.rec['destroyed'], [], 'the window stays until the old one stands')

    def test_without_the_clients_class_too(self):
        with patch.dict(sys.modules, {'gui.impl.lobby.common.browser_view': None}), self.assertLogs(LOG, level='WARNING') as logs:
            self.say(action='fullscreen', on=True, state=STATE)
        self.assertIn('failed at step client classes', logs.output[0])
        self.assertEqual(len(self.old_opened()), 1)

    def wait_out(self):
        with self.assertLogs(LOG, level='WARNING') as logs:
            for _ in range(int(presentation.FULLSCREEN_WAIT)): self.tick(1)
        self.assertEqual(len(logs.output), 1)
        return logs.output[0]

    def test_a_view_that_stands_but_shows_nothing_gives_way(self):
        view = self.open(shown=False)
        view.model.states.update(Browser='loaded', Page='loaded', Tex='failed')
        self.say(action='viewState', state='battle=b1&at=6.00')
        self.assertIn('failed at step picture (failed)', self.wait_out())
        self.assertEqual((view.dead, self.browsers, self.old_opened()), (True, {}, ['host=game&view=full&battle=b1&at=6.00']))
        # the window is gone by then: the old view failing too opens it
        fails = [c for c in self.rec['callbacks'] if c[0] == presentation.FULLSCREEN_WAIT]
        with self.assertLogs(LOG, level='WARNING'): fails[-1][1]()
        self.assertEqual(self.opened, [('host=game&battle=b1&at=6.00', presentation.REPLAYS)])

    def test_a_view_that_never_stands_gives_way_and_is_not_tried_again(self):
        view = self.open(stands=False)
        self.say(action='fullscreen', on=True, state=STATE)         # a second click: one view only
        self.assertIs(self.rec['window'].content, view)
        self.assertIn('failed at step view', self.wait_out())
        self.assertEqual((view.dead, len(self.old_opened()), self.rec['destroyed']), (True, 1, []))
        self.say(action='fullScreenBy', by='new')                   # the page says its setting at every opening: no new try
        self.say(action='fullscreen', on=True, state=STATE)
        self.assertEqual(len(self.old_opened()), 2)
        self.say(action='fullScreenBy', by='old')
        self.say(action='fullScreenBy', by='new')
        self.assertIsNot(self.open(), view)

    def test_a_page_that_does_not_load_there_is_tried_in_the_old_view(self):
        view = self.open(shown=False)
        view.browser.onLoadEnd('url', False, -3)
        with self.assertLogs(LOG, level='WARNING') as logs: self.tick(presentation.FAILED_WAIT)
        self.assertIn('failed at step page load (code -3)', logs.output[0])
        self.assertEqual((len(self.old_opened()), view.dead), (1, True))

    def test_a_battle_closes_it_at_once_opening_or_standing(self):
        for stands in (True, False):
            for event in ('onArenaCreated', 'onAccountBecomeNonPlayer'):
                with self.subTest((stands, event)):
                    view = self.open(stands=stands)
                    getattr(self.events, event)()
                    self.assertEqual((view.dead, self.opened, presentation.fullscreen_open(), presentation.new_view_opening()), (True, [], False, None))
                    self.tick(1)
                    self.assertEqual((self.old_opened(), len(getattr(self.events, event))), ([], 0))
        self.assertEqual(presentation.view_mode(), 'full')

    def test_the_client_taking_the_view_away_leaves_nothing(self):
        view = self.open()
        self.rec['window'].destroy()
        self.assertEqual((presentation.fullscreen_open(), len(self.events.onArenaCreated)), (False, 0))
        self.tick(1)
        self.assertEqual((view.dead, self.old_opened()), (True, []))


if __name__ == '__main__':
    unittest.main()
