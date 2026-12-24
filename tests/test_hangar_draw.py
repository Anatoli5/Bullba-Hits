"""The hangar left undrawn behind the full-screen view (23.12.2026, BACKLOG 244): mod/local_armor_inspector/hangar_draw.py and
its places in presentation.py. The stand-ins keep the client's contract as read from the bytecode of 2.4.2.2 (HangarSpace,
ClientHangarSpace, PlayerEvents, BigWorld.worldDrawEnabled with and without an argument); what the game gains is for the game.

    python -m pytest tests/test_hangar_draw.py
"""
import json
import sys
import types
import unittest
from unittest.mock import patch

from tests import test_new_view
from tests.test_new_view import LOG, STATE, Event, channel, presentation


class World(object):
    """BigWorld.worldDrawEnabled and the hangar's space with the client's own calls of it."""
    def __init__(self):
        self.on, self.calls, self.breaks = True, [], None
        self.onSpaceDestroy, self.onSpaceCreate, self.spaceInited = Event(), Event(), True

    def switch(self, *value):
        if self.breaks == 'switch' or value and self.breaks == value[0]: raise RuntimeError('no such call')
        if not value: return self.on
        self.on = value[0]

    def ours(self, *value):
        """The call as the mod makes it."""
        if value: self.calls.append(value[0])
        return self.switch(*value)

    def goes(self):     # HangarSpace.destroy: its event first, then ClientHangarSpace.__destroy
        self.onSpaceDestroy(True)
        self.spaceInited = False
        self.on = False

    def loads(self):    # ClientHangarSpace.create, then __waitLoadingSpace while it loads
        self.on = False
        self.on = True

    def stands(self):
        self.spaceInited = True
        self.onSpaceCreate()


class HangarBehind(test_new_view.NewView):
    """In the trial's view (NewView's stand-ins) and, view 'old', in the frameless one."""
    def setUp(self):
        super().setUp()
        self.world = world = World()
        for name in ('onEnqueued', 'onDisconnected'): setattr(self.events, name, Event())
        IHangarSpace = type('IHangarSpace', (), {})
        utils = types.ModuleType('skeletons.gui.shared.utils')
        utils.IHangarSpace = IHangarSpace
        mods = {'skeletons.gui.shared': types.ModuleType('skeletons.gui.shared'), 'skeletons.gui.shared.utils': utils}
        dependency = sys.modules['helpers.dependency']
        instance = dependency.instance
        for context in (patch.dict(sys.modules, mods), patch.object(dependency, 'instance', lambda cls: world if cls is IHangarSpace else instance(cls)),
                        patch.object(sys.modules['BigWorld'], 'worldDrawEnabled', world.ours, create=True),
                        patch.object(presentation, '_hangar', presentation.hangar_draw.HangarDraw(presentation._hangar.wanted))):
            context.start()
            self.addCleanup(context.stop)

    def listeners(self):
        return [len(e) for e in (self.world.onSpaceDestroy, self.world.onSpaceCreate, self.events.onEnqueued, self.events.onDisconnected)]

    def stand(self, kind):
        """The full screen stands in the game's `kind` view."""
        self.say(action='fullScreenBy', by=kind)
        if kind == 'new': return self.open()
        presentation._full['class'] = None
        self.say(action='fullscreen', on=True, state=STATE)
        view = presentation.fullscreen_class()(self.rec['events'][-1]['ctx'])
        view._populate()
        return view

    def ways(self):
        """Every way out: its name, what happens."""
        event = lambda name: lambda view: getattr(self.events, name)(0)
        return [('the page\'s button', lambda view: self.say(action='fullscreen', on=False, state=STATE)),
                ('the page\'s close', lambda view: self.say(action='fullscreen', on=False, close=True)),
                ('Esc', lambda view: view.onCloseView() if presentation.is_new_view(view) else view.onEscapePress()),
                ('the client takes the view away', lambda view: view.window.destroy() if presentation.is_new_view(view) else view._dispose()),
                ('the page does not load', lambda view: presentation.close_page(presentation.REPLAYS)),
                ('the other page opens', lambda view: presentation.close_other(presentation.HITS)),
                ('the queue', event('onEnqueued')), ('a battle', event('onArenaCreated')),
                ('the account goes', event('onAccountBecomeNonPlayer')), ('the connection is lost', event('onDisconnected')),
                ('the hangar goes', lambda view: self.world.goes()), ('chosen in Settings', lambda view: self.say(action='hangarDrawn', on=True)),
                ('the mod is closed', lambda view: presentation.close_hangar())]

    def test_every_way_out_gives_it_back_once(self):
        for kind in ('old', 'new'):
            for name, leave in self.ways():
                with self.subTest((kind, name)):
                    self.world.__init__()
                    self.say(action='hangarDrawn', on=False)
                    with self.assertLogs(LOG, level='INFO') as logs:
                        view = self.stand(kind)
                        self.assertEqual((self.world.calls, self.world.on), ([False], False))
                        leave(view)
                        self.tick(0)
                        self.assertEqual(self.world.calls, [False, True])
                        if name != 'the hangar goes': self.assertTrue(self.world.on)
                        # and nothing more once the view is gone for good
                        presentation.close_page(presentation.REPLAYS)
                        self.tick(1)
                        self.events.onDisconnected()
                    self.assertEqual(self.world.calls, [False, True])
                    self.assertEqual(self.listeners(), [0, 0, 0, 0])
                    self.assertEqual(len([x for x in logs.output if 'Hangar behind the full screen' in x]), 2, 'a line for each switch')

    def test_drawn_by_default_and_the_choice_is_remembered(self):
        presentation._view = None
        self.stand('old')
        self.assertEqual((self.world.calls, self.listeners()), ([], [0, 0, 0, 0]))
        self.say(action='hangarDrawn', on=False)        # chosen while the view stands: at once
        self.say(action='hangarDrawn', on=False)        # the page says it at every opening
        self.assertEqual(self.world.calls, [False])
        with open(self.file) as stream: self.assertEqual(json.load(stream)['hangar'], 'off')
        presentation._view = None
        self.assertEqual(presentation.view_kept()['hangar'], 'off')
        with self.assertLogs(LOG, level='WARNING'):
            presentation._warned.discard('hangar-drawn') if hasattr(presentation, '_warned') else None
            self.say(action='hangarDrawn', on='no')
        self.assertEqual(self.world.calls, [False])
        with open(self.file, 'w') as stream: stream.write('{"mode": "full", "hangar": "gone"}')
        presentation._view = None
        self.assertEqual(presentation.view_kept()['hangar'], 'drawn')

    def test_a_reload_of_the_hangar(self):
        self.say(action='hangarDrawn', on=False)
        self.stand('old')
        self.world.goes()
        self.assertEqual((self.world.calls, self.world.on), ([False, True], False), 'ours given back, then the client\'s own off')
        self.world.loads()
        self.say(action='hangarDrawn', on=False)
        self.assertEqual(self.world.calls, [False, True], 'nothing while it loads')
        self.world.stands()
        self.assertEqual((self.world.calls, self.world.on), ([False, True, False], False), 'the new hangar behind the same view')
        self.say(action='fullscreen', on=False, state=STATE)
        self.assertEqual((self.world.calls, self.world.on), ([False, True, False, True], True))

    def test_opened_while_the_hangar_loads(self):
        self.say(action='hangarDrawn', on=False)
        self.world.spaceInited = False
        self.stand('old')
        self.assertEqual(self.world.calls, [])
        self.world.stands()
        self.assertEqual(self.world.calls, [False])

    def test_after_a_queue_it_is_not_taken_again(self):
        self.say(action='hangarDrawn', on=False)
        self.stand('old')
        self.events.onEnqueued(1)
        self.world.goes()
        self.world.loads()
        self.world.stands()
        self.say(action='hangarDrawn', on=False)
        self.assertEqual((self.world.calls, self.world.on), ([False, True], True))

    def test_the_clients_own_off_is_left_alone(self):
        self.say(action='hangarDrawn', on=False)
        self.world.on = False
        self.stand('old')
        self.say(action='fullscreen', on=False, state=STATE)
        self.assertEqual((self.world.calls, self.world.on), ([], False))

    def test_the_new_view_failing_gives_it_back_and_the_old_one_takes_it(self):
        self.say(action='hangarDrawn', on=False)
        view = self.stand('new')
        view.model.states.update(Tex='failed')
        self.wait_out()
        self.assertEqual((self.world.calls, len(self.old_opened())), ([False, True], 1))

    def test_a_view_that_never_stands_takes_nothing(self):
        self.say(action='hangarDrawn', on=False)
        self.open(stands=False)
        self.wait_out()
        self.assertEqual(self.world.calls, [])

    def test_errors_leave_everything_as_today(self):
        def without(name): return patch.object(sys.modules['BigWorld'], name, None)
        self.say(action='hangarDrawn', on=False)
        cases = [('the call is missing', without('worldDrawEnabled'), None), ('the call fails', None, 'switch'), ('the off fails', None, False),
                 ('no hangar service', patch.dict(sys.modules, {'skeletons.gui.shared.utils': None}), None),
                 ('an event is missing', patch.object(self.events, 'onEnqueued', new=None), None),
                 ('the events are missing', patch.dict(sys.modules, {'PlayerEvents': None}), None)]
        for name, context, breaks in cases:
            with self.subTest(name):
                self.world.__init__()
                self.world.breaks = breaks
                if context: context.start()
                try:
                    with self.assertLogs(LOG, level='WARNING') as logs: self.stand('old')
                    self.assertEqual(len(logs.output), 1)
                    self.assertTrue(self.world.on and presentation.fullscreen_open())
                    self.say(action='fullscreen', on=False, state=STATE)
                finally:
                    if context: context.stop()
                self.assertTrue(self.world.on and not presentation.fullscreen_open())
                self.assertEqual((self.listeners()[:2], len(self.events.onArenaCreated)), ([0, 0], 0))

    def test_an_error_on_the_way_out_still_gives_it_back(self):
        self.say(action='hangarDrawn', on=False)
        view = self.stand('new')
        with patch.object(presentation, 'open_in_game', side_effect=RuntimeError('no window')), patch.dict(sys.modules, {'PlayerEvents': None}):
            with self.assertRaises(Exception): presentation.leave_fullscreen(None)
        self.assertEqual((self.world.calls, self.world.on, view is None), ([False, True], True, False))


# NewView's own tests stay in its file
for _name in [n for n in dir(test_new_view.NewView) if n.startswith('test_')]: setattr(HangarBehind, _name, None)


if __name__ == '__main__':
    unittest.main()
