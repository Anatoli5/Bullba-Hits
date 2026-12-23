"""mod/local_armor_inspector/outside.py: what is started when the game's browser cannot show a page (23.12.2026)."""
import json
import os
import subprocess
import sys
import tempfile
import time
import types
import unittest
import urllib
import urllib.request
from unittest.mock import patch

# presentation.py is Python 2.7 source for the game (as tests/test_page_channel.py)
if not hasattr(urllib, 'pathname2url'): urllib.pathname2url = urllib.request.pathname2url

from mod.local_armor_inspector import presentation
from mod.local_armor_inspector import outside


class Outside(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.home = os.path.abspath(self.temp.name)
        self.hits, self.replays = os.path.join(self.home, 'Viewer.html'), os.path.join(self.home, 'web', 'playback.html')

    def install(self):
        os.mkdir(os.path.join(self.home, 'app'))
        exe = os.path.join(self.home, 'app', 'BullbaHits.exe')
        open(exe, 'w').close()
        return exe

    def test_the_installed_program_is_started_on_the_page(self):
        exe = self.install()
        with patch.object(subprocess, 'Popen') as popen, patch.object(os, 'startfile', create=True) as browser:
            self.assertTrue(outside.start(self.hits, 'hits'))
            self.assertTrue(outside.start(self.replays, 'replays'))
        self.assertEqual([c.args[0] for c in popen.call_args_list], [[exe, 'hits'], [exe, 'replays']])
        self.assertFalse(browser.called)

    def test_no_program_or_one_that_does_not_start_leaves_the_system_browser(self):
        with patch.object(os, 'startfile', create=True) as browser:
            self.assertTrue(outside.start(self.replays, 'replays'))
            self.install()
            with patch.object(subprocess, 'Popen', side_effect=OSError('blocked')):
                self.assertTrue(outside.start(self.hits, 'hits'))
        self.assertEqual([c.args[0] for c in browser.call_args_list],
                         [os.path.join(self.home, 'Replays.html'), os.path.join(self.home, 'Viewer.html')])

    def test_the_vehicle_is_left_for_the_page_before_the_program_starts(self):
        self.install()
        os.mkdir(os.path.join(self.home, 'data'))
        asked = os.path.join(self.home, 'data', 'open.js')
        def started(*args, **kw): self.assertTrue(os.path.isfile(asked))
        with patch.object(subprocess, 'Popen', side_effect=started):
            self.assertTrue(outside.start(self.hits, 'hits', 'vehicle=usa-A120_M48A5'))
        value = json.loads(open(asked).read().split('(', 1)[1].rsplit(')', 1)[0])
        self.assertEqual((value[0], value[1]['state']), ('open', 'vehicle=usa-A120_M48A5'))
        self.assertLess(abs(time.time() * 1000 - value[1]['at']), 60000)

    def test_nothing_opened_is_told_and_is_not_a_success(self):
        with patch.object(os, 'startfile', create=True, side_effect=OSError('none')), patch.object(outside, 'tell') as tell:
            self.assertFalse(outside.start(self.hits, 'hits'))
        self.assertEqual(tell.call_count, 1)

    def test_only_the_browsers_refusal_is_remembered(self):
        with patch.dict(outside._state, refused=False):
            self.assertFalse(outside.refused(404))
            self.assertTrue(outside.refused(418))
            self.assertTrue(outside.refused())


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
    def __init__(self, url):
        self.url, self.onLoadEnd = url, Event()

    def navigate(self, url): self.url = url


class Controller(object):
    """BrowserController as open_in_game uses it (its contract: tests/py27/window_blank.py)."""
    def __init__(self): self.browsers, self.opened, self.onBrowserDeleted = {}, 0, Event()
    def getBrowser(self, browser_id): return self.browsers.get(browser_id)

    def load(self, url=None, browserID=None, **kw):
        self.opened += 1
        self.browsers[self.opened] = Web(url)
        return lambda done, n=self.opened: done(n)

    def delBrowser(self, browser_id):
        del self.browsers[browser_id]
        self.onBrowserDeleted(browser_id)


class RefusedPage(unittest.TestCase):
    """The user, 22.12: a client without a modpack - the window opens and stands on 'loading content' for ever. By his
    game.log the page's load ends with code 418 about 20 ms after the open."""
    def setUp(self):
        self.controller, self.timers, self.asked, self.started, self.states = Controller(), [], [], [], []
        def module(name, **names):
            mod = types.ModuleType(name)
            for key, value in names.items(): setattr(mod, key, value)
            return mod
        messages = module('gui.SystemMessages', pushMessage=lambda *a, **k: None, SM_TYPE=types.SimpleNamespace(Error='Error'))
        dialogs = module('gui.DialogsInterface', showDialog=lambda meta, callback: self.asked.append((meta, callback)))
        dependency = module('helpers.dependency', instance=lambda cls: self.controller)
        stubs = {'gui': module('gui', SystemMessages=messages, DialogsInterface=dialogs), 'gui.SystemMessages': messages,
                 'gui.DialogsInterface': dialogs, 'helpers': module('helpers', dependency=dependency), 'helpers.dependency': dependency,
                 'gui.Scaleform.daapi.view.dialogs': module('d', SimpleDialogMeta=dict, ConfirmDialogButtons=lambda *a: a),
                 'skeletons': module('skeletons'), 'skeletons.gui': module('skeletons.gui'),
                 'skeletons.gui.game_control': module('g', IBrowserController=object),
                 'GUI': module('GUI', screenResolution=lambda: (2560.0, 1440.0)),
                 'BigWorld': module('BigWorld', callback=lambda delay, fn: self.timers.append((delay, fn)))}
        for name in ('gui.Scaleform', 'gui.Scaleform.daapi', 'gui.Scaleform.daapi.view'): stubs[name] = module(name)
        for context in (patch.dict(sys.modules, stubs), patch.dict(outside._state, refused=False, agreed=False, asking=False),
                        patch.dict(presentation._paths), patch.dict(presentation._fragments), patch.object(presentation, '_browser_id', None),
                        patch.dict(presentation._viewer, browser_id=None, trace=None), patch.object(presentation, '_trace', None),
                        patch.object(outside, 'start', lambda path, page, state='': self.started.append(page) or self.states.append(state) or True),
                        patch.object(presentation, 'web_handlers', lambda: [])):
            context.start()
            self.addCleanup(context.stop)
        self.page = tempfile.NamedTemporaryFile(suffix='.html', delete=False)
        self.page.close()
        self.addCleanup(os.remove, self.page.name)

    def open(self, window=presentation.HITS):
        presentation.open_in_game(self.page.name, 'host=game', window=window)
        return self.controller.getBrowser(self.controller.opened)

    def tick(self):
        due, self.timers = [fn for delay, fn in self.timers if delay <= 1], []
        for fn in due: fn()

    def test_the_stuck_window_goes_and_the_player_is_asked(self):
        web = self.open()
        web.onLoadEnd(web.url, False, 418)
        self.assertEqual((len(self.controller.browsers), self.asked), (1, []))      # nothing from inside the client's own report
        self.tick()
        self.assertEqual((len(self.controller.browsers), len(self.asked)), (0, 1))
        self.asked[-1][1](False)
        self.assertEqual(self.started, [])
        self.open(presentation.REPLAYS)                                              # asked at once, no window
        self.assertEqual((self.controller.opened, len(self.asked)), (1, 2))
        self.asked[-1][1](True)
        self.open()                                                                  # agreed: no more questions
        self.assertEqual((self.controller.opened, len(self.asked), self.started), (1, 2, ['replays', 'hits']))

    def test_the_vehicle_of_the_menu_goes_outside_with_the_page(self):
        fragment = 'host=game&vehicle=usa-A120_M48A5&hangar=1&probe=upload'
        presentation.open_in_game(self.page.name, fragment)
        web = self.controller.getBrowser(1)
        web.onLoadEnd(web.url, False, 418)
        self.tick()
        self.asked[-1][1](True)
        presentation.open_in_game(self.page.name, 'host=game&vehicle=ussr-R45_IS-7')
        self.assertEqual(self.states, ['vehicle=usa-A120_M48A5&hangar=1', 'vehicle=ussr-R45_IS-7'])

    def test_a_good_load_after_a_failed_one_keeps_the_window(self):
        web = self.open()
        web.onLoadEnd(web.url, False, 0)
        web.onLoadEnd(web.url, True, 200)
        self.tick()
        self.assertEqual((len(self.controller.browsers), self.asked), (1, []))

    def test_the_full_screen_view_is_followed_too(self):
        web, gone = Web('x'), []
        view = types.SimpleNamespace(getBrowser=lambda: web, destroy=lambda: gone.append(1))
        presentation._paths[presentation.REPLAYS] = self.page.name
        with patch.dict(presentation._full, view=view, window=presentation.REPLAYS):
            presentation.follow_full_load(view)
            presentation.follow_full_load(view)
            self.assertEqual(len(web.onLoadEnd), 1)
            web.onLoadEnd('x', False, 418)
            self.tick()
            self.assertEqual((len(gone), len(self.asked)), (1, 1))

    def test_the_pages_button_opens_it_outside_on_the_next_tick(self):
        self.open()
        presentation._handle_web_command(types.SimpleNamespace(action='openOutside', page='hits'), None)
        self.assertEqual((self.started, len(self.controller.browsers)), ([], 1))
        self.tick()
        self.assertEqual((self.started, len(self.controller.browsers)), (['hits'], 0))


if __name__ == '__main__': unittest.main()
