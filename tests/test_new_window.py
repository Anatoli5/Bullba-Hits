"""Bullba Replays' window in the game's Gameface interface, a trial (23.12.2026, BACKLOG 244): new_window.py and what
presentation.py does with it. The stand-ins keep the client's contract as read from the bytecode of 2.4.2.2
(gui/impl/common/browser, browser_model, gui/impl/pub/window_impl, frameworks/wulf); whether the game draws the window, takes
the clicks right and how fast it is, is for the game to tell.

    python -m pytest tests/test_new_window.py
"""
import json
import os
import sys
import types
import unittest
from unittest.mock import patch

from tests import test_new_view
from tests.test_new_view import LOG, STATE, Event, channel, presentation
from mod.local_armor_inspector import new_window
from tools import build

OPEN = presentation.open_in_game        # test_new_view's stand puts its own in its place
LEAVING = ('onEnqueued', 'onArenaCreated', 'onAccountBecomeNonPlayer', 'onDisconnected')


class Model(test_new_view.Model):
    """BrowserModel: as many properties and commands as it was made for, numbered in their order."""
    def __init__(self, properties=7, commands=4):
        super(Model, self).__init__()
        self.room, self.names, self.values, self.commands = (properties, commands), [], [], []
        self._initialize()
        assert (len(self.names), len(self.commands)) == self.room, (self.names, self.commands)

    def _initialize(self):
        for name in ('id', 'browserState', 'pageState', 'texState', 'httpStatusCode', 'title', 'waitingMessage'): self._addStringProperty(name, '')
        for name in ('createWebView', 'focus', 'unfocus', 'reload'): setattr(self, name, self._addCommand(name))

    def _addStringProperty(self, name, value): self.names.append(name); self.values.append(value)
    def _setString(self, index, value): self.values[index] = value

    def _addCommand(self, name):
        self.commands.append(name)
        return Event()


class NewWindow(test_new_view.NewView):
    def setUp(self):
        super(NewWindow, self).setUp()
        rec, test, browsers = self.rec, self, self.browsers
        for name in LEAVING: setattr(self.events, name, Event())
        self.page = os.path.join(os.path.dirname(self.file), 'playback.html')
        with open(self.page, 'w') as stream: stream.write('<html>')
        self.windows, self.old, self.loading, self.keys = [], [], [], []
        self.quick = True
        self.ids = iter(range(601, 700))

        class Browser(object):
            def __init__(self, url='', settings=None, webHandlersMap=None, preload=False):
                if test.breaks == 'view': raise RuntimeError('no view')
                self._url, self.settings, self.handlers, self.window, self.dead = url, settings, webHandlersMap, None, 0
                self.onBrowserObtained, self._Browser__browserId, self._browser = Event(), 0, None
                assert preload
                self._Browser__browserId = next(test.ids)
                web = types.SimpleNamespace(onLoadEnd=Event(), focused=[], urls=[])
                web.navigate, web.focus, web.unfocus = web.urls.append, lambda: web.focused.append(True), lambda: web.focused.append(False)
                browsers[self._Browser__browserId] = web
                if test.quick: self._browser = web

            def arrives(self):
                self._browser = browsers[self._Browser__browserId]
                self.onBrowserObtained(self._browser)

            browser = property(lambda self: self._browser)
            url = property(lambda self: self._url)
            def getViewModel(self): return self.settings['model']
            def _getEvents(self): return ((self.getViewModel().focus, lambda: None),)
            def _finalize(self): browsers.pop(self._Browser__browserId, None)
            def destroyWindow(self): self.window.destroy() if self.window else self.gone()

            def subscribe(self):
                for event, handler in self._getEvents(): event += handler

            def gone(self):
                if self.dead: return
                self.dead += 1
                for event, handler in self._getEvents(): event -= handler
                self._finalize()

        class WindowImpl(object):
            def __init__(self, wndFlags, layer=None, content=None, parent=None, name=''):
                if test.breaks == 'window': raise RuntimeError('no window')
                self.flags, self.layer, self.content, self.parent, content.window = wndFlags, layer, content, parent, self
                self.position, self.size, self.hidden = (0, 0), (0, 0), False
                test.windows.append(self)

            def load(self):
                if test.breaks == 'load': raise RuntimeError('not loaded')
                full = presentation._full['view']
                self.beside = full is not None or any(w is not self and not w.content.dead for w in test.windows)
                self.content.subscribe()

            def isHidden(self): return self.hidden
            def show(self): self.hidden = False
            def center(self): self.position = tuple((a - b) / 2.0 for a, b in zip(self.parent.size, self.size))
            def move(self, x, y): self.position = (x, y)
            def destroy(self): self.content.gone()

        def module(name, **names):
            m = types.ModuleType(name)
            m.__dict__.update(names)
            return m

        class Node(object):
            """R.mods: a name it does not have gives an empty resource."""
            def __init__(self, **names): self.names = names
            def dyn(self, name): return self.names.get(name, Node())
            def __call__(self): return -1
        self.layouts = Node(bullba_hits=Node(views=Node(BrowserWindow=lambda: 88)))
        main = types.SimpleNamespace(size=(2560, 1440))
        gen = sys.modules['gui.impl.gen']
        mods = {'gui.impl.common': module('common'), 'gui.impl.gen.view_models': module('vm'), 'gui.impl.gen.view_models.common': module('c'),
                'gui.impl.common.browser': module('browser', Browser=Browser, BrowserSettings=lambda **k: k),
                'gui.impl.gen.view_models.common.browser_model': module('browser_model', BrowserModel=Model),
                'GUI': module('GUI', screenResolution=lambda: (2560, 1440), mcursor=lambda: types.SimpleNamespace(position=(0.0, 0.0))),
                'Keys': module('Keys', KEY_LEFTMOUSE=256, KEY_RIGHTMOUSE=257, KEY_MIDDLEMOUSE=258)}
        gen.R.mods = self.layouts
        sys.modules['gui.impl.pub'].WindowImpl = WindowImpl
        sys.modules['frameworks.wulf'].WindowLayer.WINDOW = 'window'
        sys.modules['BigWorld'].isKeyDown = lambda key: key in self.keys
        sys.modules['gui'].SystemMessages = types.SimpleNamespace(pushMessage=lambda *a, **k: None)
        dependency = sys.modules['helpers.dependency']
        control, loader = sys.modules['skeletons.gui.game_control'].IBrowserController, sys.modules['skeletons.gui.impl'].IGuiLoader
        dependency.instance(control).load = lambda url, **k: self.old.append(url.split('#')[1]) or (lambda done: None)
        dependency.instance(loader).windowsManager = types.SimpleNamespace(getMainWindow=lambda: main)
        for context in (patch.dict(sys.modules, mods), patch.object(presentation, 'open_in_game', OPEN),
                        patch.object(presentation, '_new_window', new_window.NewWindow(presentation)), patch.object(new_window, '_classes', None),
                        patch.object(presentation, '_window_step', None), patch.object(presentation.outside, 'refused', lambda: False),
                        patch.object(presentation, '_load_listener', self.loading.append)):
            context.start()
            self.addCleanup(context.stop)
        presentation._viewer.update(path=self.page, browser_id=None, trace=None)
        presentation._paths[presentation.REPLAYS] = self.page
        self.trial = presentation._new_window
        self.say(action='fullScreenBy', by='old')
        self.say(action='windowBy', by='new')

    def ask(self, state=STATE): presentation.open_in_game(self.page, 'host=game&' + state, window=presentation.REPLAYS)

    def tell(self, name, **args):
        """The layout's word."""
        event = getattr(self.windows[-1].content.getViewModel(), name)
        event(args) if args else event()

    def laid(self):
        window = self.windows[-1]
        window.size = (2357, 1301)
        self.tell('onSized', scale=1, left=1, top=33, laid='2357x1301', picture='2355x1267 at 1')

    def stand(self, state=STATE):
        self.ask(state)
        self.laid()
        view = self.windows[-1].content
        view.model = view.getViewModel()
        view.model.states = dict.fromkeys(view.model.states, 'loaded')
        self.tick(1)
        return view

    def gone(self, view):
        """Destroyed once, nothing of it left, nothing listens."""
        self.assertEqual((view.dead, self.trial.view, presentation.window_open(presentation.REPLAYS)), (1, None, False))
        self.assertNotIn(view._Browser__browserId, self.browsers)
        self.assertEqual([name for name in LEAVING if self.trial.leave in getattr(self.events, name)], [])
        self.assertEqual(sum(len(getattr(view.getViewModel(), name)) for name in new_window.COMMANDS), 0)

    def test_the_choice_is_remembered_and_the_old_window_is_the_default(self):
        with open(self.file) as stream: self.assertEqual(json.load(stream)['windowBy'], 'new')
        with open(self.file, 'w') as stream: stream.write('{"mode": "window", "windowBy": "third"}')
        presentation._view = None
        self.assertEqual(presentation.view_window(), 'old')
        with self.assertLogs(LOG, level='WARNING'): self.say(action='windowBy', by='other')
        self.assertEqual(presentation.view_window(), 'old')

    def test_with_old_nothing_of_the_trial_is_touched(self):
        self.say(action='windowBy', by='old')
        with patch.object(new_window, 'classes', side_effect=AssertionError), patch.object(new_window, 'layout_id', side_effect=AssertionError):
            self.ask()
        self.assertEqual((self.old, self.windows, len(self.events.onEnqueued)), (['host=game&' + STATE], [], 0))

    def test_the_hits_page_always_opens_in_the_old_window(self):
        presentation.open_in_game(self.page, 'host=game')
        self.assertEqual((self.old, self.windows), (['host=game'], []))

    def test_it_opens_at_the_old_windows_size_in_the_middle(self):
        with self.assertLogs(LOG, level='INFO') as logs: view = self.stand()
        window, setup = self.windows[-1], json.loads(view.getViewModel().values[7])
        self.assertEqual((window.flags, window.layer, view.settings['layoutID'], view.settings['flags']), (1, 'window', 88, 'view'))
        self.assertEqual((view.url.split('#')[1], [h.name for h in view.handlers]), ('host=game&by=new&' + STATE, [presentation.WEB_COMMAND]))
        self.assertEqual((setup['width'], setup['height']), tuple(presentation.window_size(presentation.WINDOW_STEP_DEFAULT)))
        self.assertEqual(window.position, (101.5, 69.5))
        self.assertEqual((view.browser.allowMiddleClick, view.browser.ignoreCtrlClick, view.browser.focused), (True, False, []))
        self.assertIn('the page is shown', logs.output[-1])
        self.assertIn('window 2357x1301 at 102,70 px on 2560x1440', logs.output[-1])
        view.browser.onLoadEnd('url', True)
        self.assertEqual((self.old, self.loading, presentation.window_open(presentation.REPLAYS)), ([], [True, False], True))
        # opened again: the same window on the new address
        self.ask('battle=b2')
        self.assertTrue(view.browser.urls[0].endswith('#host=game&by=new&battle=b2'))
        self.assertEqual(len(self.windows), 1)

    def test_a_size_button_sizes_the_open_window(self):
        """The user, 24.12: the size buttons did nothing in the new window. The page tells its step at every load too."""
        view = self.stand()
        window, model = self.windows[-1], view.getViewModel()
        first = model.values[7]
        self.say(action='windowSize', step=presentation.WINDOW_STEP_DEFAULT)
        self.assertIs(model.values[7], first)       # the step it has: nothing is laid out anew
        with self.assertLogs(LOG, level='INFO') as logs: self.say(action='windowSize', step=5)
        setup, size = json.loads(model.values[7]), tuple(presentation.window_size(5))
        self.assertEqual((setup['width'], setup['height'], setup['title']), size + (json.loads(first)['title'],))
        self.assertIn('size step 6 of 7 asked: page %dx%d px' % size, logs.output[-1])
        window.size = (size[0] + 2, size[1] + 34)
        self.tell('onSized', scale=1, left=1, top=33, laid='', picture='')
        self.assertEqual(window.position, ((2560 - window.size[0]) / 2.0, (1440 - window.size[1]) / 2.0))
        self.assertEqual((len(self.windows), view.browser.urls, self.trial.step), (1, [], 5))       # the same window, page not loaded anew
        # one that cannot be sized stays as it is, and the next opening takes the step
        with patch.object(model, 'setSetup', side_effect=RuntimeError('gone')), self.assertLogs(LOG, level='WARNING'):
            self.say(action='windowSize', step=2)
        self.assertIs(self.trial.view, view)
        self.trial.close('test', now=True)
        self.say(action='windowSize', step=6)
        self.ask()
        self.assertEqual(json.loads(self.windows[-1].content.getViewModel().values[7])['width'], presentation.window_size(6)[0])

    def test_a_late_browser_goes_to_the_last_address(self):
        self.quick = False
        self.ask()
        self.ask('battle=b2')
        view = self.windows[-1].content
        view.arrives()
        self.assertEqual([u.split('#')[1] for u in view.browser.urls], ['host=game&by=new&battle=b2'])

    def test_every_failing_step_opens_the_old_window_with_one_line(self):
        for step in ('view', 'window', 'load', 'layout', 'client classes'):
            with self.subTest(step):
                self.breaks, self.old[:] = step, []
                self.say(action='windowBy', by='old')
                self.say(action='windowBy', by='new')
                new_window._classes = None
                with patch.object(self.layouts, 'names', {} if step == 'layout' else self.layouts.names), \
                        patch.dict(sys.modules, {'gui.impl.common.browser': None} if step == 'client classes' else {}), \
                        self.assertLogs(LOG, level='WARNING') as logs:
                    self.ask()
                self.assertEqual(len(logs.output), 1)
                self.assertIn('failed at step %s (' % step, logs.output[0])
                self.assertEqual((self.old, self.browsers, self.trial.view), (['host=game&' + STATE], {}, None))
                self.assertEqual(len(self.events.onEnqueued), 0)
                self.ask()                                          # not tried again
                self.say(action='windowBy', by='new')               # the page says its setting at every opening
                self.ask()
                self.assertEqual(len(self.old), 3)

    def test_a_window_that_shows_nothing_gives_way(self):
        for laid, step in ((False, 'layout script'), (True, 'browser (initialization)')):
            with self.subTest(step):
                self.old[:] = []
                self.say(action='windowBy', by='old')
                self.say(action='windowBy', by='new')
                self.ask()
                view = self.windows[-1].content
                if laid: self.laid()
                self.assertIn('failed at step ' + step, self.wait_out())
                self.assertEqual(self.old, ['host=game&' + STATE])
                self.gone(view)

    def test_a_page_that_does_not_load_there_is_tried_in_the_old_window(self):
        view = self.stand()
        view.browser.onLoadEnd('url', False, -3)
        with self.assertLogs(LOG, level='WARNING') as logs: self.tick(presentation.FAILED_WAIT)
        self.assertIn('failed at step page load (code -3)', logs.output[0])
        self.assertEqual(self.old, ['host=game&' + STATE])
        self.gone(view)

    def test_its_button_closes_it_but_not_inside_its_own_command(self):
        view = self.stand()
        self.tell('onClose')
        self.tell('onClose')
        self.assertEqual(view.dead, 0)
        self.tick()
        self.gone(view)
        self.assertEqual((self.old, self.loading[-1]), ([], None))
        self.assertIsNot(self.stand(), view)

    def test_a_queue_a_battle_and_the_end_of_the_connection_close_it_at_once(self):
        for name in LEAVING:
            for shown in (True, False):
                with self.subTest((name, shown)):
                    if shown: self.stand()
                    else: self.ask()
                    view = self.windows[-1].content
                    getattr(self.events, name)()
                    self.gone(view)
                    self.tick(1)
                    self.assertEqual((view.dead, self.old), (1, []))

    def test_the_mods_end_and_the_client_close_it_too(self):
        view = self.stand()
        presentation.close_new_window()
        self.gone(view)
        view = self.stand()
        self.windows[-1].destroy()
        self.gone(view)
        self.tick(1)
        self.assertEqual((self.old, self.trial.failed), ([], False))

    def test_the_other_page_takes_its_place(self):
        view = self.stand()
        presentation.close_other(presentation.HITS)
        self.tick()
        self.tick()
        self.gone(view)

    def test_full_screen_and_back(self):
        for by in ('old', 'new'):
            with self.subTest(by):
                self.say(action='fullScreenBy', by=by)
                view = self.stand()
                self.say(action='fullscreen', on=True, state='battle=b1&at=7.00')
                self.assertEqual(view.dead, 0, 'it stays until the full screen stands')
                if by == 'new':
                    full = self.rec['window'].content
                    full._onLoaded()
                else:
                    full = types.SimpleNamespace(destroy=lambda: self.rec['destroyed'].append('full'))
                    presentation.fullscreen_stood(full)
                self.tick()
                self.gone(view)
                self.say(action='fullscreen', on=False, state='battle=b1&at=9.00')
                self.tick()
                window = self.windows[-1]
                self.assertIsNot(window.content, view)
                self.assertFalse(window.beside, 'the client would destroy a full screen that stands')
                self.assertTrue(full.dead if by == 'new' else 'full' in self.rec['destroyed'])
                self.assertEqual((window.content.url.split('#')[1], self.old), ('host=game&by=new&battle=b1&at=9.00', []))
                self.trial.close('the test', now=True)

    def test_back_from_full_screen_to_the_old_window_where_the_new_one_failed(self):
        self.trial.failed = True
        full = types.SimpleNamespace(destroy=lambda: self.rec['destroyed'].append('full'))
        presentation._full['view'] = full
        self.say(action='fullscreen', on=False, state=STATE)
        self.assertEqual((self.old, self.windows, self.rec['destroyed']), (['host=game&' + STATE], [], ['full']))

    def test_the_focus_goes_with_the_mouse_and_waits_for_a_held_button(self):
        view = self.stand()
        self.tell('onEnter')
        self.tell('onLeave')
        self.assertEqual(view.browser.focused, [True, False])
        self.tell('onEnter')
        self.keys.append(257)
        self.tell('onLeave')
        self.tick(new_window.HOLD)
        self.assertEqual(view.browser.focused, [True, False, True])
        del self.keys[:]
        self.tick(new_window.HOLD)
        self.assertEqual(view.browser.focused, [True, False, True, False])

    def test_the_first_click_and_the_first_after_a_move_are_compared_in_the_log(self):
        self.stand()
        def click():
            self.tell('onPress', x=1177, y=617)
            self.say(action='windowClick', report={'x': 1177, 'y': 616, 'w': 2355, 'h': 1267})
        with self.assertLogs(LOG, level='INFO') as logs:
            click()
            click()
            self.tell('onMoved')
            click()
        self.assertEqual(len(logs.output), 2)
        self.assertIn("click 1: the game's mouse at 1280,720 px, by the window's place 1177,617 in the page's area; the layout got "
                      "1177,617, the page 1177,616 of 2355x1267", logs.output[0])
        self.tell('onMoved')
        self.tell('onPress', x=5, y=6)
        with self.assertLogs(LOG, level='INFO') as logs: self.tick(new_window.CLICK_WAIT)
        self.assertIn('the layout got 5,6, the page -,- of NonexNone', logs.output[0])

    def test_the_layout_is_packed_where_the_client_looks_for_it(self):
        folder = build.ROOT / 'mod' / 'gameface'
        files = build.gameface_files([p.relative_to(build.ROOT).as_posix() for p in folder.rglob('*') if p.is_file()])
        self.assertEqual(sorted(files), ['res/gui/gameface/mods/bullba_hits/BrowserWindow.' + e for e in ('css', 'html', 'js')] +
                         ['res/gui/gen_resources/bullba_hits.json'])
        entry, = json.loads(files['res/gui/gen_resources/bullba_hits.json'].read_text(encoding='utf-8'))
        self.assertEqual(entry['id'], 'R.mods.' + '.'.join(new_window.LAYOUT))
        self.assertIn(entry['path'].replace('coui://', 'res/'), files)
        script = files['res/gui/gameface/mods/bullba_hits/BrowserWindow.js'].read_text(encoding='utf-8')
        for name in new_window.COMMANDS: self.assertIn("command('%s'" % name, script)


# the stand alone is taken from there, its tests stay there
for _name in [n for n in dir(test_new_view.NewView) if n.startswith('test_')]: setattr(NewWindow, _name, None)


if __name__ == '__main__':
    unittest.main()
